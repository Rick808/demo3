(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NaigwaDetect = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var MAX_EDGE = 360;
  var FACE_SCORE_MIN = 0.55;

  function analyze(imageData, options) {
    var opts = options || {};
    var frame = downscale(imageData, MAX_EDGE);
    var view = classify(frame);
    var decision = decide(view);
    var traits = null;
    if (decision.verdict === "person" || decision.verdict === "anime") {
      traits = extractTraits(view, decision.verdict);
    } else if (decision.verdict === "uncertain" || opts.forceCharacter) {
      traits = extractTraits(view, guessKind(view));
    }
    if (opts.forceCharacter && decision.verdict !== "person" && decision.verdict !== "anime") {
      decision = {
        verdict: traits.kind === "anime" ? "anime" : "person",
        confidence: 0.5,
        forced: true,
        reason: "已按你的确认换装。没有稳定的面部时，发色和衣服取自人物轮廓，轮廓也不清楚时改取画面中部。"
      };
    }
    return {
      verdict: decision.verdict,
      confidence: decision.confidence,
      forced: !!decision.forced,
      reason: decision.reason,
      signals: publicSignals(view, decision),
      traits: decision.verdict === "neither" && !opts.forceCharacter ? null : traits
    };
  }

  function downscale(imageData, maxEdge) {
    var width = imageData.width;
    var height = imageData.height;
    var data = imageData.data;
    var edge = Math.max(width, height);
    if (edge <= maxEdge) return { width: width, height: height, data: data };
    var scale = maxEdge / edge;
    var w = Math.max(1, Math.round(width * scale));
    var h = Math.max(1, Math.round(height * scale));
    var out = new Uint8ClampedArray(w * h * 4);
    for (var y = 0; y < h; y++) {
      var sy = Math.min(height - 1, Math.floor(y / scale));
      for (var x = 0; x < w; x++) {
        var sx = Math.min(width - 1, Math.floor(x / scale));
        var si = (sy * width + sx) * 4;
        var di = (y * w + x) * 4;
        out[di] = data[si];
        out[di + 1] = data[si + 1];
        out[di + 2] = data[si + 2];
        out[di + 3] = data[si + 3];
      }
    }
    return { width: w, height: h, data: out };
  }

  function classify(frame) {
    var w = frame.width;
    var h = frame.height;
    var src = frame.data;
    var n = w * h;
    var luma = new Uint8Array(n);
    var kind = new Uint8Array(n);
    var borderR = [];
    var borderG = [];
    var borderB = [];
    var counts = { skin: 0, pale: 0, fantasy: 0, nature: 0, opaque: 0 };

    for (var i = 0; i < n; i++) {
      var r = src[i * 4];
      var g = src[i * 4 + 1];
      var b = src[i * 4 + 2];
      var a = src[i * 4 + 3];
      luma[i] = (0.299 * r + 0.587 * g + 0.114 * b) | 0;
      if (a < 20) {
        kind[i] = 0;
        continue;
      }
      counts.opaque++;
      var x = i % w;
      var y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        borderR.push(r);
        borderG.push(g);
        borderB.push(b);
      }
      if (isRegularSkin(r, g, b)) {
        kind[i] = 1;
        counts.skin++;
      } else if (isPaleSkin(r, g, b)) {
        kind[i] = 2;
        counts.pale++;
      } else if (isGlobalFantasy(r, g, b)) {
        kind[i] = 3;
        counts.fantasy++;
      } else if (isBrownHair(r, g, b)) {
        kind[i] = 4;
      } else if (isDarkHair(r, g, b)) {
        kind[i] = 5;
      } else if (isNature(r, g, b)) {
        kind[i] = 6;
        counts.nature++;
      } else {
        kind[i] = 7;
      }
    }

    var border = {
      r: median(borderR.length ? borderR : [240]),
      g: median(borderG.length ? borderG : [240]),
      b: median(borderB.length ? borderB : [240])
    };
    var fg = new Uint8Array(n);
    for (var p = 0; p < n; p++) {
      if (src[p * 4 + 3] < 20) continue;
      var pr = src[p * 4];
      var pg = src[p * 4 + 1];
      var pb = src[p * 4 + 2];
      var k = kind[p];
      if (k === 1 || k === 2 || k === 3 || k === 4 || k === 5 || colorDist(pr, pg, pb, border) > 48) {
        fg[p] = 1;
      }
    }

    var shape = bestUpright(fg, w, h);
    var face = findFace(kind, luma, w, h);
    var hairNear = 0;
    if (face) {
      var zone = hairZone(face, w, h);
      for (var hy = zone.y; hy < zone.y + zone.h; hy++) {
        for (var hx = zone.x; hx < zone.x + zone.w; hx++) {
          var hi = hy * w + hx;
          if (kind[hi] === 3 || isGreenHair(src[hi * 4], src[hi * 4 + 1], src[hi * 4 + 2])) hairNear++;
        }
      }
    }

    var denom = Math.max(1, counts.opaque);
    var view = {
      w: w,
      h: h,
      src: src,
      luma: luma,
      kind: kind,
      fg: fg,
      border: border,
      shape: shape,
      face: face,
      skinRatio: counts.skin / denom,
      paleRatio: counts.pale / denom,
      fantasyRatio: counts.fantasy / denom,
      natureRatio: counts.nature / denom,
      fantasyNear: face ? hairNear / Math.max(1, face.w * face.h) : 0
    };
    attachHairTop(view);
    return view;
  }

  function decide(view) {
    var faceOk = view.face && view.face.score >= FACE_SCORE_MIN;
    var skinish = view.skinRatio + view.paleRatio;
    if (faceOk) {
      if (view.fantasyNear >= 0.12) {
        return {
          verdict: "anime",
          confidence: round2(view.face.score),
          reason: "找到了面部结构，头顶又有粉、蓝、紫、绿这类高饱和发色，按动漫角色换成奶蛙。"
        };
      }
      return {
        verdict: "person",
        confidence: round2(view.face.score),
        reason: "找到了肤色和一对眼睛样的暗点，按真人换成奶蛙。"
      };
    }

    var upright = view.shape && view.shape.upright;
    var hairy = view.shape && view.shape.hairTop > 0.18;
    if (upright && (hairy || skinish >= 0.02)) {
      return {
        verdict: "uncertain",
        confidence: 0.42,
        reason: "有一块直立的轮廓，像背影、遮挡或画得很简的角色，但眼睛不够清楚。你可以确认图里有没有人物。"
      };
    }
    if (skinish >= 0.045) {
      return {
        verdict: "uncertain",
        confidence: 0.4,
        reason: "有一些肤色，但没有稳定的五官。你可以确认这是不是人物或角色。"
      };
    }
    if (view.natureRatio >= 0.3) {
      return {
        verdict: "neither",
        confidence: 0.86,
        reason: "画面以天空、植物或大地颜色为主，没有检测到人物或动漫角色，所以不会换成奶蛙。"
      };
    }
    return {
      verdict: "neither",
      confidence: 0.74,
      reason: "没有检测到人脸、成片肤色或动漫角色的发色。这张图按风景或静物处理，不会换成奶蛙。"
    };
  }

  function guessKind(view) {
    if (view.fantasyNear >= 0.12) return "anime";
    return "person";
  }

  function findFace(kind, luma, w, h) {
    var best = null;
    var minSide = Math.min(w, h);
    var sizes = [0.22, 0.34, 0.48, 0.64];
    for (var s = 0; s < sizes.length; s++) {
      var fw = Math.max(28, Math.round(minSide * sizes[s]));
      var fh = Math.round(fw * 1.15);
      var step = Math.max(5, Math.round(fw / 5));
      for (var y = 0; y + fh < h; y += step) {
        for (var x = 0; x + fw < w; x += step) {
          var cx = x + (fw >> 1);
          var cy = y + Math.round(fh * 0.45);
          var ck = kind[cy * w + cx];
          if (ck !== 1 && ck !== 2) continue;
          var score = scoreFace(kind, luma, w, h, x, y, fw, fh);
          if (score <= 0) continue;
          var area = fw * fh;
          var tighter = best && score >= best.score - 0.04 && area < best.area;
          if (!best || score > best.score + 0.12 || tighter) {
            best = { x: x, y: y, w: fw, h: fh, score: score, area: area };
          }
        }
      }
    }
    if (!best || best.score <= 0) return null;
    return best;
  }

  function scoreFace(kind, luma, w, h, x, y, fw, fh) {
    var skin = 0;
    var seen = 0;
    var y1 = Math.min(h, y + fh);
    var x1 = Math.min(w, x + fw);
    var stride = fw > 80 ? 2 : 1;
    for (var yy = y; yy < y1; yy += stride) {
      for (var xx = x; xx < x1; xx += stride) {
        var k = kind[yy * w + xx];
        seen++;
        if (k === 1 || k === 2) skin++;
      }
    }
    if (!seen || skin / seen < 0.34) return 0;

    var left = regionStats(luma, w, x + fw * 0.12, y + fh * 0.24, fw * 0.28, fh * 0.28);
    var right = regionStats(luma, w, x + fw * 0.60, y + fh * 0.24, fw * 0.28, fh * 0.28);
    var gap = regionStats(luma, w, x + fw * 0.42, y + fh * 0.26, fw * 0.16, fh * 0.24);
    var cheek = regionStats(luma, w, x + fw * 0.28, y + fh * 0.62, fw * 0.44, fh * 0.2);
    if (left.dark < 4 || right.dark < 4) return 0;
    if (cheek.mean < 70) return 0;
    if (Math.abs(left.cy - right.cy) > fh * 0.12) return 0;
    var sep = Math.abs(left.cx - right.cx);
    if (sep < fw * 0.2 || sep > fw * 0.78) return 0;
    if (gap.dark > (left.dark + right.dark) * 0.55) return 0;
    if (Math.abs(left.dark - right.dark) / Math.max(left.dark, right.dark) > 0.72) return 0;
    var contrast = cheek.mean - (left.mean + right.mean) / 2;
    if (contrast < 8) return 0;
    var mass = (left.dark + right.dark) / Math.max(16, fw * 0.22);
    return Math.max(0, Math.min(1, mass * 0.65 + Math.min(contrast, 40) / 80));
  }

  function regionStats(luma, w, x, y, rw, rh) {
    var x0 = Math.max(0, Math.round(x));
    var y0 = Math.max(0, Math.round(y));
    var x1 = Math.max(x0 + 1, Math.round(x + rw));
    var y1 = Math.max(y0 + 1, Math.round(y + rh));
    var dark = 0;
    var sum = 0;
    var count = 0;
    var sx = 0;
    var sy = 0;
    for (var yy = y0; yy < y1; yy++) {
      var row = yy * w;
      for (var xx = x0; xx < x1; xx++) {
        var v = luma[row + xx];
        sum += v;
        count++;
        if (v < 68) {
          dark++;
          sx += xx;
          sy += yy;
        }
      }
    }
    return {
      dark: dark,
      mean: count ? sum / count : 0,
      cx: dark ? sx / dark : x0 + rw / 2,
      cy: dark ? sy / dark : y0 + rh / 2
    };
  }

  function bestUpright(mask, w, h) {
    var seen = new Uint8Array(w * h);
    var stack = new Int32Array(w * h);
    var best = null;
    for (var i = 0; i < mask.length; i++) {
      if (!mask[i] || seen[i]) continue;
      var sp = 0;
      stack[sp++] = i;
      seen[i] = 1;
      var area = 0;
      var minX = w;
      var minY = h;
      var maxX = 0;
      var maxY = 0;
      var rowMin = new Int16Array(h);
      var rowMax = new Int16Array(h);
      for (var ry = 0; ry < h; ry++) {
        rowMin[ry] = w;
        rowMax[ry] = -1;
      }
      while (sp) {
        var cur = stack[--sp];
        var x = cur % w;
        var y = (cur / w) | 0;
        area++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (x < rowMin[y]) rowMin[y] = x;
        if (x > rowMax[y]) rowMax[y] = x;
        if (x > 0 && mask[cur - 1] && !seen[cur - 1]) { seen[cur - 1] = 1; stack[sp++] = cur - 1; }
        if (x + 1 < w && mask[cur + 1] && !seen[cur + 1]) { seen[cur + 1] = 1; stack[sp++] = cur + 1; }
        if (y > 0 && mask[cur - w] && !seen[cur - w]) { seen[cur - w] = 1; stack[sp++] = cur - w; }
        if (y + 1 < h && mask[cur + w] && !seen[cur + w]) { seen[cur + w] = 1; stack[sp++] = cur + w; }
      }
      if (area < w * h * 0.04) continue;
      var bw = maxX - minX + 1;
      var bh = maxY - minY + 1;
      var aspect = bh / Math.max(1, bw);
      var topW = bandWidth(rowMin, rowMax, minY + bh * 0.04, minY + bh * 0.28);
      var midW = bandWidth(rowMin, rowMax, minY + bh * 0.34, minY + bh * 0.62);
      var headNarrow = midW > 0 && topW < midW * 0.9 && topW > midW * 0.22;
      var upright = aspect > 1.02 && bh > h * 0.38 && bw < w * 0.9;
      if (!upright && !headNarrow) continue;
      var candidate = {
        minX: minX, minY: minY, maxX: maxX, maxY: maxY,
        area: area, upright: upright || headNarrow, headNarrow: headNarrow,
        hairTop: 0, topW: topW, midW: midW, lowW: bandWidth(rowMin, rowMax, minY + bh * 0.72, maxY)
      };
      if (!best || area > best.area) best = candidate;
    }
    return best;
  }

  function bandWidth(rowMin, rowMax, y0, y1) {
    var a = Math.max(0, Math.round(y0));
    var b = Math.min(rowMin.length - 1, Math.round(y1));
    var sum = 0;
    var n = 0;
    for (var y = a; y <= b; y++) {
      if (rowMax[y] >= rowMin[y]) {
        sum += rowMax[y] - rowMin[y] + 1;
        n++;
      }
    }
    return n ? sum / n : 0;
  }

  function extractTraits(view, kind) {
    var box = traitBox(view);
    var hair = collect(view, box.hair, function (k, r, g, b, border) {
      if (k === 1 || k === 2) return false;
      if (k === 3 || k === 4 || k === 5 || isGreenHair(r, g, b)) return true;
      return colorDist(r, g, b, border) > 36 && (0.299 * r + 0.587 * g + 0.114 * b) < 210;
    });
    var torso = collect(view, box.torso, function (k, r, g, b, border) {
      if (k === 1 || k === 2) return false;
      return colorDist(r, g, b, border) > 28;
    });
    var lower = collect(view, box.lower, function (k, r, g, b, border) {
      if (k === 1 || k === 2) return false;
      return colorDist(r, g, b, border) > 28;
    });
    var hairColor = hair.color || { r: 92, g: 64, b: 48 };
    var primary = torso.color || { r: 196, g: 92, b: 86 };
    var secondary = lower.color || shade(primary, 0.78);
    var hairStyle = hairStyleOf(view, box, hair);
    if (hair.count < 24) hairStyle = "none";
    var outfitKind = outfitKindOf(view, box, primary, secondary);
    var pose = poseOf(view, box);
    var expression = expressionOf(view);
    var accessories = accessoriesOf(view, box, hairColor);
    var prop = propOf(view, box, primary, secondary, hairColor);
    return {
      kind: kind,
      hairStyle: hairStyle,
      hairColor: hairColor,
      outfitKind: outfitKind,
      outfitPrimary: primary,
      outfitSecondary: secondary,
      pose: pose.pose,
      arms: pose.arms,
      expression: expression,
      accessories: accessories,
      prop: prop,
      labels: {
        kind: kind === "anime" ? "动漫角色" : "真人",
        hair: hairLabel(hairStyle),
        outfit: outfitLabel(outfitKind),
        pose: poseLabel(pose),
        expression: expression === "open" ? "张嘴" : "微笑",
        accessories: accessoryLabel(accessories),
        prop: propLabel(prop)
      }
    };
  }

  function traitBox(view) {
    if (view.face && view.face.score >= 0.35) {
      var f = view.face;
      return {
        anchor: "face",
        face: f,
        hair: clampBox(view, f.x - f.w * 0.55, f.y - f.h * 0.85, f.w * 2.1, f.h * 1.05),
        torso: clampBox(view, f.x - f.w * 0.35, f.y + f.h * 0.9, f.w * 1.7, f.h * 1.35),
        lower: clampBox(view, f.x - f.w * 0.45, f.y + f.h * 2.15, f.w * 1.9, f.h * 1.5),
        full: clampBox(view, f.x - f.w * 0.8, f.y - f.h * 0.7, f.w * 2.6, f.h * 4.2)
      };
    }
    var s = view.shape;
    if (s) {
      var bw = s.maxX - s.minX + 1;
      var bh = s.maxY - s.minY + 1;
      return {
        anchor: "shape",
        face: null,
        hair: { x: s.minX, y: s.minY, w: bw, h: Math.max(8, bh * 0.28) },
        torso: { x: s.minX, y: s.minY + bh * 0.28, w: bw, h: Math.max(8, bh * 0.34) },
        lower: { x: s.minX, y: s.minY + bh * 0.62, w: bw, h: Math.max(8, bh * 0.38) },
        full: { x: s.minX, y: s.minY, w: bw, h: bh }
      };
    }
    var cw = Math.round(view.w * 0.42);
    var ch = Math.round(view.h * 0.72);
    var cx = Math.round((view.w - cw) / 2);
    var cy = Math.round((view.h - ch) / 2);
    return {
      anchor: "center",
      face: null,
      hair: { x: cx, y: cy, w: cw, h: Math.round(ch * 0.28) },
      torso: { x: cx, y: cy + Math.round(ch * 0.28), w: cw, h: Math.round(ch * 0.36) },
      lower: { x: cx, y: cy + Math.round(ch * 0.64), w: cw, h: Math.round(ch * 0.36) },
      full: { x: cx, y: cy, w: cw, h: ch }
    };
  }

  function collect(view, box, accept) {
    var buckets = new Map();
    var count = 0;
    var minX = Infinity;
    var minY = Infinity;
    var maxX = -1;
    var maxY = -1;
    var left = 0;
    var right = 0;
    var lowSide = 0;
    var runs = 0;
    var runRows = 0;
    var x0 = box.x | 0;
    var y0 = box.y | 0;
    var x1 = Math.min(view.w, Math.round(box.x + box.w));
    var y1 = Math.min(view.h, Math.round(box.y + box.h));
    var mid = (x0 + x1) / 2;
    for (var y = y0; y < y1; y++) {
      var inRun = false;
      var rowRuns = 0;
      for (var x = x0; x < x1; x++) {
        var i = y * view.w + x;
        var r = view.src[i * 4];
        var g = view.src[i * 4 + 1];
        var b = view.src[i * 4 + 2];
        if (!accept(view.kind[i], r, g, b, view.border, x, y)) {
          inRun = false;
          continue;
        }
        if (!inRun) {
          rowRuns++;
          inRun = true;
        }
        count++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (x < mid) left++;
        else right++;
        if (y > y0 + (y1 - y0) * 0.72) lowSide++;
        var key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        var bucket = buckets.get(key);
        if (!bucket) buckets.set(key, bucket = { n: 0, r: 0, g: 0, b: 0 });
        bucket.n++;
        bucket.r += r;
        bucket.g += g;
        bucket.b += b;
      }
      if (rowRuns) {
        runs += rowRuns;
        runRows++;
      }
    }
    var color = null;
    var second = null;
    buckets.forEach(function (bucket) {
      var entry = {
        n: bucket.n,
        color: {
          r: Math.round(bucket.r / bucket.n),
          g: Math.round(bucket.g / bucket.n),
          b: Math.round(bucket.b / bucket.n)
        }
      };
      if (!color || entry.n > color.n) {
        second = color;
        color = entry;
      } else if (!second || entry.n > second.n) second = entry;
    });
    var style = "short";
    if (count >= 24) {
      var spanH = Math.max(1, maxY - minY);
      var boxH = Math.max(1, y1 - y0);
      var spiky = runRows > 0 && runs / runRows >= 3.4 && spanH < boxH * 0.7;
      if (spiky) style = "spiky";
      else if (lowSide > count * 0.16 && spanH > boxH * 0.62) style = "long";
      else if (spanH > boxH * 0.48) style = "bob";
      else if (spanH < boxH * 0.42 && (maxX - minX) < (x1 - x0) * 0.55 && minY <= y0 + 4) style = "bun";
      else style = "short";
    }
    return {
      count: count,
      color: color ? color.color : null,
      second: second ? second.color : null,
      secondShare: second && color ? second.n / color.n : 0,
      style: style,
      lowSide: lowSide,
      minX: count ? minX : 0,
      minY: count ? minY : 0,
      maxX: count ? maxX : 0,
      maxY: count ? maxY : 0
    };
  }

  function hairStyleOf(view, box, hair) {
    if (!hair || hair.count < 24) return "short";
    var probe = {
      x: box.full.x,
      y: box.hair.y,
      w: box.full.w,
      h: Math.max(box.hair.h, box.full.h * 0.78)
    };
    var left = 0;
    var right = 0;
    var sideLow = 0;
    var topRuns = 0;
    var topRows = 0;
    var x0 = probe.x | 0;
    var y0 = probe.y | 0;
    var x1 = Math.min(view.w, Math.round(probe.x + probe.w));
    var y1 = Math.min(view.h, Math.round(probe.y + probe.h));
    var mid = (x0 + x1) / 2;
    var gutter = Math.max(4, (x1 - x0) * 0.16);
    for (var y = y0; y < y1; y++) {
      var rowRuns = 0;
      var inRun = false;
      for (var x = x0; x < x1; x++) {
        if (Math.abs(x - mid) < gutter) {
          inRun = false;
          continue;
        }
        var i = y * view.w + x;
        var k = view.kind[i];
        var pr = view.src[i * 4];
        var pg = view.src[i * 4 + 1];
        var pb = view.src[i * 4 + 2];
        var naturalHair = k === 4 || k === 5;
        var fantasy = k === 3 || isGreenHair(pr, pg, pb);
        var cap = y < y0 + (y1 - y0) * 0.3;
        var sameHair = hair.color && hueDistance({ r: pr, g: pg, b: pb }, hair.color) < 26;
        if (!(naturalHair || (fantasy && (cap || sameHair)))) {
          inRun = false;
          continue;
        }
        if (!inRun) {
          rowRuns++;
          inRun = true;
        }
        if (x < mid) left++;
        else right++;
        if (y > y0 + (y1 - y0) * 0.45) sideLow++;
      }
      if (y < y0 + (y1 - y0) * 0.28 && rowRuns) {
        topRuns += rowRuns;
        topRows++;
      }
    }
    var sideCount = left + right;
    var balanced = left > sideCount * 0.28 && right > sideCount * 0.28;
    if (topRows > 2 && topRuns / topRows >= 3.2 && sideLow < sideCount * 0.25) return "spiky";
    if (balanced && sideLow > sideCount * 0.32 && sideCount > 36) return "twin";
    if (sideLow > sideCount * 0.28 && sideCount > 36) return "long";
    if (sideLow < Math.max(12, sideCount * 0.12) && (hair.style === "bob" || hair.style === "long")) return "short";
    return hair.style || "short";
  }

  function outfitKindOf(view, box, primary, secondary) {
    var hueGap = hueDistance(primary, secondary);
    var top = view.face ? view.face.y + view.face.h * 0.95 : Math.round(view.h * 0.32);
    var span = Math.max(8, view.h - top);
    var waist = colorWidth(view, top, top + span * 0.28, primary);
    var hem = colorWidth(view, top + span * 0.58, view.h - 1, primary);
    if (hem > waist * 1.28 && waist > 8 && hueGap < 36) return "dress";
    if (hueGap >= 26) return "separates";
    return "shirt";
  }

  function colorWidth(view, y0, y1, color) {
    var sum = 0;
    var rows = 0;
    var a = Math.max(0, Math.round(y0));
    var b = Math.min(view.h - 1, Math.round(y1));
    for (var y = a; y <= b; y += 2) {
      var min = view.w;
      var max = -1;
      for (var x = 0; x < view.w; x++) {
        var i = (y * view.w + x) * 4;
        if (colorDist(view.src[i], view.src[i + 1], view.src[i + 2], color) > 62) continue;
        if (x < min) min = x;
        if (x > max) max = x;
      }
      if (max > min) {
        sum += max - min;
        rows++;
      }
    }
    return rows ? sum / rows : 0;
  }

  function poseOf(view, box) {
    var pose = "standing";
    var arms = "down";
    var full = box.full;
    if (view.shape && view.shape.lowW > view.shape.midW * 1.35 && full.h < full.w * 1.2) pose = "sitting";
    var shoulder;
    var hip;
    if (view.face && view.face.score >= 0.35) {
      var f = view.face;
      shoulder = solidWidth(view, f.y + f.h * 0.9, f.y + f.h * 1.45);
      hip = solidWidth(view, f.y + f.h * 1.9, f.y + f.h * 2.7);
      if (raisedArms(view, f)) arms = "up";
    } else {
      shoulder = solidWidth(view, full.y + full.h * 0.3, full.y + full.h * 0.46);
      hip = solidWidth(view, full.y + full.h * 0.62, full.y + full.h * 0.82);
    }
    if (arms !== "up" && shoulder > hip * 1.45 && shoulder > 10) arms = "out";
    return { pose: pose, arms: arms };
  }

  function solidWidth(view, y0, y1) {
    var a = Math.max(0, Math.round(y0));
    var b = Math.min(view.h - 1, Math.round(y1));
    var best = 0;
    for (var y = a; y <= b; y++) {
      var min = view.w;
      var max = -1;
      for (var x = 0; x < view.w; x++) {
        var i = y * view.w + x;
        if (!view.fg[i]) continue;
        var k = view.kind[i];
        if (k === 3 || k === 4 || k === 5) continue;
        if (x < min) min = x;
        if (x > max) max = x;
      }
      if (max > min) best = Math.max(best, max - min);
    }
    return best;
  }

  function raisedArms(view, face) {
    var y0 = Math.max(0, Math.round(face.y - face.h * 0.1));
    var y1 = Math.round(face.y + face.h * 0.22);
    var left = 0;
    var right = 0;
    for (var y = y0; y < y1; y++) {
      for (var x = 0; x < view.w; x++) {
        var i = y * view.w + x;
        if (!view.fg[i]) continue;
        var k = view.kind[i];
        if (k === 3 || k === 4 || k === 5) continue;
        if (x < face.x - 4) left++;
        else if (x > face.x + face.w + 4) right++;
      }
    }
    return left > 16 && right > 16;
  }

  function expressionOf(view) {
    if (!view.face || view.face.score < 0.35) return "smile";
    var f = view.face;
    var mouth = regionStats(view.luma, view.w, f.x + f.w * 0.3, f.y + f.h * 0.7, f.w * 0.4, f.h * 0.2);
    var cheek = regionStats(view.luma, view.w, f.x + f.w * 0.3, f.y + f.h * 0.55, f.w * 0.4, f.h * 0.12);
    if (mouth.dark > 6 && cheek.mean - mouth.mean > 28 && mouth.dark / Math.max(1, (f.w * 0.4 * f.h * 0.2)) > 0.08) {
      return "open";
    }
    return "smile";
  }

  function accessoriesOf(view, box, hairColor) {
    var list = [];
    if (view.face && hasGlasses(view, view.face)) {
      list.push({ type: "glasses", color: { r: 42, g: 38, b: 36 } });
    }
    var hat = findHat(view, box, hairColor);
    if (hat) list.push(hat);
    var bow = findBow(view, box, hairColor);
    if (bow) list.push(bow);
    return list;
  }

  function hasGlasses(view, face) {
    var y = Math.round(face.y + face.h * 0.36);
    if (y < 0 || y >= view.h) return false;
    var x0 = Math.round(face.x + face.w * 0.08);
    var x1 = Math.round(face.x + face.w * 0.92);
    var darkRun = 0;
    var longest = 0;
    for (var x = x0; x <= x1; x++) {
      if (view.luma[y * view.w + x] < 90) {
        darkRun++;
        if (darkRun > longest) longest = darkRun;
      } else darkRun = 0;
    }
    return longest > face.w * 0.5;
  }

  function findHat(view, box, hairColor) {
    var band = {
      x: box.hair.x,
      y: box.hair.y,
      w: box.hair.w,
      h: Math.max(4, box.hair.h * 0.38)
    };
    var top = collect(view, band, function (k, r, g, b, border) {
      return k !== 1 && k !== 2 && colorDist(r, g, b, border) > 30;
    });
    if (!top.color || top.count < 20) return null;
    if (colorDist(top.color.r, top.color.g, top.color.b, hairColor) < 48 && hueDistance(top.color, hairColor) < 18) {
      return null;
    }
    return { type: "hat", color: top.color };
  }

  function findBow(view, box, hairColor) {
    var sideW = Math.max(6, box.hair.w * 0.28);
    var left = collect(view, { x: box.hair.x, y: box.hair.y, w: sideW, h: box.hair.h }, vividOnly);
    var right = collect(view, {
      x: box.hair.x + box.hair.w - sideW,
      y: box.hair.y,
      w: sideW,
      h: box.hair.h
    }, vividOnly);
    var pick = null;
    if (left.count >= 12 && left.count < 180 && colorDist(left.color.r, left.color.g, left.color.b, hairColor) > 55) {
      pick = { type: "bow", color: left.color };
    }
    if (right.count >= 12 && right.count < 180 && (!pick || right.count > left.count)) {
      if (colorDist(right.color.r, right.color.g, right.color.b, hairColor) > 55) {
        pick = { type: "bow", color: right.color };
      }
    }
    return pick;
  }

  function vividOnly(k) {
    return k === 3;
  }

  function propOf(view, box, outfit, secondary, hair) {
    var body = propBody(view, box);
    var zones = [
      { side: "left", box: { x: body.x - body.w * 0.2, y: body.y, w: body.w * 0.55, h: body.h } },
      { side: "right", box: { x: body.x + body.w * 0.5, y: body.y, w: body.w * 0.7, h: body.h } }
    ];
    var best = null;
    for (var i = 0; i < zones.length; i++) {
      var zone = clampBox(view, zones[i].box.x, zones[i].box.y, zones[i].box.w, zones[i].box.h);
      var found = largestBlob(view, zone, function (k, r, g, b, border) {
        if (k === 1 || k === 2 || k === 4 || k === 5 || k === 6) return false;
        var pixel = { r: r, g: g, b: b };
        if (colorDist(r, g, b, border) < 40) return false;
        if (colorDist(r, g, b, outfit) < 58) return false;
        if (secondary && colorDist(r, g, b, secondary) < 58) return false;
        if (hueDistance(pixel, hair) < 16 || colorDist(r, g, b, hair) < 48) return false;
        return true;
      });
      if (!found || found.count < 18) continue;
      var bw = found.maxX - found.minX + 1;
      var bh = found.maxY - found.minY + 1;
      if (bw < 4 || bh < 4) continue;
      if (found.count / (bw * bh) < 0.35) continue;
      if (!best || found.count > best.count) {
        best = { count: found.count, color: found.color, side: zones[i].side, bw: bw, bh: bh };
      }
    }
    if (!best) return null;
    var aspect = best.bh / Math.max(1, best.bw);
    var shape = "box";
    if (aspect > 1.75 && best.bw < body.w * 0.28) shape = "wand";
    else if (aspect < 1.4) shape = "ball";
    return { shape: shape, color: best.color, side: best.side };
  }

  function largestBlob(view, zone, accept) {
    var seen = new Uint8Array(view.w * view.h);
    var stack = [];
    var best = null;
    for (var y = zone.y; y < zone.y + zone.h; y++) {
      for (var x = zone.x; x < zone.x + zone.w; x++) {
        var start = y * view.w + x;
        if (seen[start]) continue;
        var sr = view.src[start * 4];
        var sg = view.src[start * 4 + 1];
        var sb = view.src[start * 4 + 2];
        if (!accept(view.kind[start], sr, sg, sb, view.border)) {
          seen[start] = 1;
          continue;
        }
        stack.length = 0;
        stack.push(start);
        seen[start] = 1;
        var count = 0;
        var minX = x;
        var maxX = x;
        var minY = y;
        var maxY = y;
        var br = 0;
        var bg = 0;
        var bb = 0;
        var sp = 1;
        while (sp) {
          var cur = stack[--sp];
          var cx = cur % view.w;
          var cy = (cur / view.w) | 0;
          count++;
          br += view.src[cur * 4];
          bg += view.src[cur * 4 + 1];
          bb += view.src[cur * 4 + 2];
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          var neighbors = [cur - 1, cur + 1, cur - view.w, cur + view.w];
          for (var n = 0; n < 4; n++) {
            var nxt = neighbors[n];
            if (nxt < 0 || nxt >= seen.length || seen[nxt]) continue;
            var nx = nxt % view.w;
            var ny = (nxt / view.w) | 0;
            if (nx < zone.x || nx >= zone.x + zone.w || ny < zone.y || ny >= zone.y + zone.h) continue;
            var rr = view.src[nxt * 4];
            var gg = view.src[nxt * 4 + 1];
            var bl = view.src[nxt * 4 + 2];
            if (!accept(view.kind[nxt], rr, gg, bl, view.border)) {
              seen[nxt] = 1;
              continue;
            }
            seen[nxt] = 1;
            stack[sp++] = nxt;
          }
        }
        if (!best || count > best.count) {
          best = {
            count: count,
            minX: minX,
            maxX: maxX,
            minY: minY,
            maxY: maxY,
            color: { r: Math.round(br / count), g: Math.round(bg / count), b: Math.round(bb / count) }
          };
        }
      }
    }
    return best;
  }

  function propBody(view, box) {
    if (view.face && view.face.score >= 0.35) {
      var f = view.face;
      return {
        x: f.x - f.w * 1.3,
        y: f.y + f.h * 0.35,
        w: f.w * 3.6,
        h: Math.max(f.h * 2.4, view.h - (f.y + f.h * 0.45))
      };
    }
    if (view.shape) {
      return {
        x: view.shape.minX,
        y: view.shape.minY,
        w: view.shape.maxX - view.shape.minX + 1,
        h: view.shape.maxY - view.shape.minY + 1
      };
    }
    return box.full;
  }

  function publicSignals(view, decision) {
    return {
      verdict: decision.verdict,
      skin: pct(view.skinRatio + view.paleRatio),
      face: view.face ? round2(view.face.score) : 0,
      fantasyHair: pct(view.fantasyNear),
      fantasyImage: pct(view.fantasyRatio),
      nature: pct(view.natureRatio),
      upright: !!(view.shape && view.shape.upright)
    };
  }

  function hairZone(face, w, h) {
    return clampBox({ w: w, h: h }, face.x - face.w * 0.25, face.y - face.h * 0.28, face.w * 1.5, face.h * 0.62);
  }

  function clampBox(view, x, y, bw, bh) {
    var x0 = Math.max(0, Math.round(x));
    var y0 = Math.max(0, Math.round(y));
    var x1 = Math.min(view.w, Math.round(x + bw));
    var y1 = Math.min(view.h, Math.round(y + bh));
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  function isRegularSkin(r, g, b) {
    if (r < 108 || g < 42 || b < 24) return false;
    var rg = r / (g + 1);
    if (rg < 1.04 || rg > 1.8) return false;
    if (b > r || g - b > 78) return false;
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    if (max - min < 16) return false;
    var hsl = rgbToHsl(r, g, b);
    if (hsl.s < 0.16 || hsl.l < 0.22 || hsl.l > 0.9) return false;
    if (hsl.h > 48 && hsl.h < 340) return false;
    return true;
  }

  function isPaleSkin(r, g, b) {
    if (r < 205 || g < 165 || b < 145) return false;
    if (r + 6 < g || b > g + 18) return false;
    if (r - b < 22 || r - b > 92) return false;
    if (g - b > 55) return false;
    return Math.max(r, g, b) - Math.min(r, g, b) >= 22;
  }

  function isGlobalFantasy(r, g, b) {
    var hsl = rgbToHsl(r, g, b);
    if (hsl.s < 0.45 || hsl.l < 0.2 || hsl.l > 0.8) return false;
    if (hsl.h >= 185 && hsl.h <= 235 && hsl.l > 0.62) return false;
    if (hsl.h >= 265) return true;
    if (hsl.h >= 175 && hsl.h <= 250) return true;
    if (hsl.h >= 42 && hsl.h <= 68 && hsl.l > 0.55 && hsl.s > 0.7) return true;
    return false;
  }

  function isGreenHair(r, g, b) {
    var hsl = rgbToHsl(r, g, b);
    return hsl.h >= 78 && hsl.h <= 165 && hsl.s > 0.55 && hsl.l > 0.28 && hsl.l < 0.72;
  }

  function isBrownHair(r, g, b) {
    if (r < 28 || r > 155 || g >= r || b >= g + 8) return false;
    var hsl = rgbToHsl(r, g, b);
    return hsl.h >= 6 && hsl.h <= 42 && hsl.s >= 0.22 && hsl.l >= 0.08 && hsl.l <= 0.46;
  }

  function isDarkHair(r, g, b) {
    var y = 0.299 * r + 0.587 * g + 0.114 * b;
    if (y > 46) return false;
    var hsl = rgbToHsl(r, g, b);
    if (hsl.s > 0.4 && hsl.h > 170 && hsl.h < 260) return false;
    return true;
  }

  function isNature(r, g, b) {
    var hsl = rgbToHsl(r, g, b);
    if (hsl.s < 0.18) return false;
    if (hsl.h >= 185 && hsl.h <= 255 && hsl.l > 0.42 && hsl.s > 0.35) return true;
    if (hsl.h >= 75 && hsl.h <= 165 && hsl.l > 0.16 && hsl.l < 0.75 && hsl.s > 0.28) return true;
    if (hsl.h >= 16 && hsl.h <= 42 && hsl.s < 0.72 && hsl.l > 0.18 && hsl.l < 0.62 && r > 90 && !isBrownHair(r, g, b)) return true;
    return false;
  }

  function rgbToHsl(r, g, b) {
    var rn = r / 255;
    var gn = g / 255;
    var bn = b / 255;
    var max = Math.max(rn, gn, bn);
    var min = Math.min(rn, gn, bn);
    var l = (max + min) / 2;
    var h = 0;
    var s = 0;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
    }
    return { h: h, s: s, l: l };
  }

  function colorDist(r, g, b, other) {
    var dr = r - other.r;
    var dg = g - other.g;
    var db = b - other.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  function hueDistance(a, b) {
    var d = Math.abs(rgbToHsl(a.r, a.g, a.b).h - rgbToHsl(b.r, b.g, b.b).h);
    return Math.min(d, 360 - d);
  }

  function shade(c, f) {
    return {
      r: clamp255(c.r * f),
      g: clamp255(c.g * f),
      b: clamp255(c.b * f)
    };
  }

  function median(values) {
    var copy = values.slice().sort(function (a, b) { return a - b; });
    return copy[copy.length >> 1];
  }

  function clamp255(v) { return Math.max(0, Math.min(255, Math.round(v))); }
  function round2(v) { return Math.round(v * 100) / 100; }
  function pct(v) { return Math.round(v * 1000) / 10; }

  function hairLabel(style) {
    return {
      none: "几乎看不清头发",
      short: "短发",
      bob: "齐肩发",
      long: "长发",
      twin: "双马尾",
      spiky: "刺发",
      bun: "发髻"
    }[style] || "短发";
  }
  function outfitLabel(kind) {
    return { shirt: "上衣", separates: "上下装", dress: "裙装" }[kind] || "上衣";
  }
  function poseLabel(pose) {
    var arms = { down: "双手自然下垂", out: "双臂张开", up: "举手" }[pose.arms] || "双手自然下垂";
    return (pose.pose === "sitting" ? "坐下" : "站立") + "，" + arms;
  }
  function accessoryLabel(list) {
    if (!list.length) return "没有明显配饰";
    return list.map(function (item) {
      if (item.type === "glasses") return "眼镜";
      if (item.type === "hat") return "帽子";
      if (item.type === "bow") return "蝴蝶结";
      return "配饰";
    }).join("、");
  }
  function propLabel(prop) {
    if (!prop) return "没有明显手持物";
    var name = { wand: "细长道具", ball: "圆形道具", box: "方块道具" }[prop.shape] || "道具";
    return name + "，在画面" + (prop.side === "left" ? "左侧" : "右侧");
  }

  function attachHairTop(view) {
    if (!view.shape) return;
    var s = view.shape;
    var total = 0;
    var hair = 0;
    var y1 = Math.round(s.minY + (s.maxY - s.minY + 1) * 0.32);
    for (var y = s.minY; y <= y1; y++) {
      for (var x = s.minX; x <= s.maxX; x++) {
        var i = y * view.w + x;
        if (!view.fg[i]) continue;
        total++;
        var k = view.kind[i];
        if (k === 3 || k === 4 || k === 5) hair++;
      }
    }
    view.shape.hairTop = total ? hair / total : 0;
  }

  return { analyze: analyze };
});
