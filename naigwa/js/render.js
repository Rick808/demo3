(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.NaigwaRender = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var BASE_SRC = "assets/naigwa-base.svg";
  var VIEW = 400;
  var BODY = { cx: 200, cy: 206, r: 150 };
  var basePromise = null;

  function loadBase(src) {
    if (!basePromise) {
      basePromise = new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error("奶蛙底片没有载入")); };
        img.src = src || BASE_SRC;
      });
    }
    return basePromise;
  }

  function draw(canvas, source, traits) {
    return loadBase().then(function (base) {
      paint(canvas, source, traits, base);
    });
  }

  function paint(canvas, source, traits, base) {
    var cssW = 800;
    var cssH = 960;
    var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var layout = layoutFor(traits);
    drawBackground(ctx, source, cssW, cssH);
    drawShadow(ctx, layout);
    drawHair(ctx, layout, traits);
    ctx.drawImage(base, layout.cx - layout.size / 2, layout.cy - layout.size / 2, layout.size, layout.size);
    drawOutfit(ctx, layout, traits);
    drawLimbs(ctx, layout, traits);
    drawProp(ctx, layout, traits);
    drawAccessories(ctx, layout, traits);
    drawExpression(ctx, layout, traits);
  }

  function layoutFor(traits) {
    var sitting = traits.pose === "sitting";
    var size = sitting ? 400 : 440;
    return {
      cx: 400,
      cy: sitting ? 500 : 470,
      size: size,
      r: size * (BODY.r / VIEW),
      sitting: sitting
    };
  }

  function drawBackground(ctx, source, w, h) {
    ctx.fillStyle = "#F6E7C8";
    ctx.fillRect(0, 0, w, h);
    if (!source) return;
    var sw = source.width || source.videoWidth;
    var sh = source.height || source.videoHeight;
    if (!sw || !sh) return;
    ctx.save();
    ctx.filter = "blur(18px)";
    var scale = Math.max(w / sw, h / sh) * 1.08;
    var dw = sw * scale;
    var dh = sh * scale;
    ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    ctx.fillStyle = "rgba(255, 248, 236, 0.58)";
    ctx.fillRect(0, 0, w, h);
  }

  function drawShadow(ctx, layout) {
    ctx.fillStyle = "rgba(92, 64, 32, 0.16)";
    ctx.beginPath();
    ctx.ellipse(layout.cx, layout.cy + layout.r * (layout.sitting ? 1.18 : 1.08), layout.r * (layout.sitting ? 1.05 : 0.82), layout.r * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHair(ctx, layout, traits) {
    if (traits.hairStyle === "none") return;
    var color = traits.hairColor || { r: 92, g: 64, b: 48 };
    ctx.fillStyle = rgb(color);
    ctx.strokeStyle = rgb(shade(color, 0.72));
    ctx.lineWidth = 3;
    var cx = layout.cx;
    var cy = layout.cy;
    var r = layout.r;
    if (traits.hairStyle !== "spiky") drawCap(ctx, cx, cy, r, traits.hairStyle === "short" ? 22 : 30);
    if (traits.hairStyle === "bob" || traits.hairStyle === "long") {
      var drop = traits.hairStyle === "long" ? r * 1.45 : r * 0.62;
      drawLock(ctx, cx - r * 0.95, cy - r * 0.35, r * 0.42, drop);
      drawLock(ctx, cx + r * 0.55, cy - r * 0.35, r * 0.42, drop);
    }
    if (traits.hairStyle === "twin") {
      drawTail(ctx, cx - r * 1.08, cy - r * 0.05, r);
      drawTail(ctx, cx + r * 1.08, cy - r * 0.05, r);
    }
    if (traits.hairStyle === "spiky") drawSpikes(ctx, cx, cy, r);
    if (traits.hairStyle === "bun") {
      ctx.beginPath();
      ctx.arc(cx, cy - r - r * 0.08, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawCap(ctx, cx, cy, r, extra) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + extra, Math.PI * 1.08, Math.PI * 1.92);
    ctx.arc(cx, cy, r - 6, Math.PI * 1.92, Math.PI * 1.08, true);
    ctx.closePath();
    ctx.fill();
  }

  function drawLock(ctx, x, y, w, h) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - w * 0.2, y + h * 0.45, x + w * 0.15, y + h);
    ctx.quadraticCurveTo(x + w * 0.85, y + h * 0.7, x + w, y + h * 0.08);
    ctx.quadraticCurveTo(x + w * 0.4, y + h * 0.2, x, y);
    ctx.fill();
  }

  function drawTail(ctx, x, y, r) {
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.55, r * 0.22, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawSpikes(ctx, cx, cy, r) {
    for (var i = 0; i < 7; i++) {
      var a = Math.PI * (1.12 + 0.76 * (i / 6));
      var bx = cx + Math.cos(a) * (r - 4);
      var by = cy + Math.sin(a) * (r - 4);
      var tx = cx + Math.cos(a) * (r + 46);
      var ty = cy + Math.sin(a) * (r + 46);
      var px = Math.cos(a + Math.PI / 2);
      var py = Math.sin(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(bx + px * 16, by + py * 16);
      ctx.lineTo(tx, ty);
      ctx.lineTo(bx - px * 16, by - py * 16);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawOutfit(ctx, layout, traits) {
    var primary = traits.outfitPrimary || { r: 196, g: 92, b: 86 };
    var secondary = traits.outfitSecondary || shade(primary, 0.75);
    var cx = layout.cx;
    var cy = layout.cy;
    var r = layout.r;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = rgb(primary);
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.92, cy + r);
    ctx.lineTo(cx - r * 0.82, cy + r * 0.46);
    ctx.quadraticCurveTo(cx - r * 0.32, cy + r * 0.7, cx, cy + r * 0.4);
    ctx.quadraticCurveTo(cx + r * 0.32, cy + r * 0.7, cx + r * 0.82, cy + r * 0.46);
    ctx.lineTo(cx + r * 0.92, cy + r);
    ctx.closePath();
    ctx.fill();
    if (traits.outfitKind === "separates" || hueDistance(primary, secondary) > 22) {
      ctx.fillStyle = rgb(secondary);
      ctx.fillRect(cx - r * 0.82, cy + r * 0.72, r * 1.64, r * 0.1);
    }
    ctx.restore();

    if (traits.outfitKind === "dress" && !layout.sitting) {
      ctx.fillStyle = rgb(primary);
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.5, cy + r * 0.62);
      ctx.lineTo(cx + r * 0.5, cy + r * 0.62);
      ctx.lineTo(cx + r * 0.98, cy + r * 1.28);
      ctx.lineTo(cx - r * 0.98, cy + r * 1.28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgb(secondary);
      ctx.fillRect(cx - r * 0.52, cy + r * 0.58, r * 1.04, r * 0.08);
    } else if (traits.outfitKind === "separates" && !layout.sitting) {
      ctx.fillStyle = rgb(secondary);
      roundRect(ctx, cx - r * 0.5, cy + r * 0.7, r * 0.38, r * 0.5, 14);
      ctx.fill();
      roundRect(ctx, cx + r * 0.12, cy + r * 0.7, r * 0.38, r * 0.5, 14);
      ctx.fill();
    }

    if (layout.sitting) {
      ctx.fillStyle = rgb(traits.outfitKind === "shirt" ? primary : secondary);
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.42, cy + r * 0.78, r * 0.46, r * 0.24, -0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 0.42, cy + r * 0.78, r * 0.46, r * 0.24, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawLimbs(ctx, layout, traits) {
    var primary = traits.outfitPrimary || { r: 196, g: 92, b: 86 };
    var cx = layout.cx;
    var cy = layout.cy;
    var r = layout.r;
    ["left", "right"].forEach(function (side) {
      var arm = armPoints(cx, cy, r, side, traits.arms, layout.sitting);
      strokeCurve(ctx, arm.shoulder, arm.bend, mid(arm.shoulder, arm.hand, 0.42), rgb(primary), r * 0.2);
      strokeCurve(ctx, mid(arm.shoulder, arm.hand, 0.36), arm.bend, arm.hand, "#F6E2B8", r * 0.16);
      ctx.fillStyle = "#F3D7A4";
      ctx.beginPath();
      ctx.arc(arm.hand.x, arm.hand.y, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#E0C28A";
      ctx.lineWidth = 3;
      ctx.stroke();
    });
    ctx.fillStyle = "#F6E2B8";
    ctx.strokeStyle = "#E0C28A";
    ctx.lineWidth = 3;
    if (layout.sitting) {
      foot(ctx, cx - r * 0.78, cy + r * 0.9, r * 0.16);
      foot(ctx, cx + r * 0.78, cy + r * 0.9, r * 0.16);
    } else if (traits.outfitKind !== "separates") {
      foot(ctx, cx - r * 0.28, cy + r * (traits.outfitKind === "dress" ? 1.3 : 1.02), r * 0.16);
      foot(ctx, cx + r * 0.28, cy + r * (traits.outfitKind === "dress" ? 1.3 : 1.02), r * 0.16);
    } else {
      foot(ctx, cx - r * 0.32, cy + r * 1.22, r * 0.15);
      foot(ctx, cx + r * 0.32, cy + r * 1.22, r * 0.15);
    }
  }

  function armPoints(cx, cy, r, side, arms, sitting) {
    var s = side === "left" ? -1 : 1;
    var shoulder = { x: cx + s * r * 0.72, y: cy + r * 0.38 };
    if (arms === "up") {
      return {
        shoulder: shoulder,
        bend: { x: cx + s * r * 1.02, y: cy - r * 0.15 },
        hand: { x: cx + s * r * 0.55, y: cy - r * 1.05 }
      };
    }
    if (arms === "out") {
      return {
        shoulder: shoulder,
        bend: { x: cx + s * r * 1.1, y: cy + r * 0.28 },
        hand: { x: cx + s * r * 1.48, y: cy + r * 0.42 }
      };
    }
    if (sitting) {
      return {
        shoulder: shoulder,
        bend: { x: cx + s * r * 0.9, y: cy + r * 0.62 },
        hand: { x: cx + s * r * 0.42, y: cy + r * 0.78 }
      };
    }
    return {
      shoulder: shoulder,
      bend: { x: cx + s * r * 1.02, y: cy + r * 0.68 },
      hand: { x: cx + s * r * 0.9, y: cy + r * 1.02 }
    };
  }

  function strokeCurve(ctx, a, b, c, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
    ctx.stroke();
  }

  function foot(ctx, x, y, radius) {
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 1.35, radius, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawProp(ctx, layout, traits) {
    if (!traits.prop) return;
    var arm = armPoints(layout.cx, layout.cy, layout.r, traits.prop.side, traits.arms, layout.sitting);
    var x = arm.hand.x;
    var y = arm.hand.y;
    var color = traits.prop.color;
    ctx.fillStyle = rgb(color);
    ctx.strokeStyle = rgb(shade(color, 0.7));
    ctx.lineWidth = 3;
    if (traits.prop.shape === "wand") {
      ctx.strokeStyle = rgb(shade(color, 0.65));
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (traits.prop.side === "left" ? -34 : 34), y - 78);
      ctx.stroke();
      ctx.fillStyle = rgb(color);
      ctx.beginPath();
      ctx.arc(x + (traits.prop.side === "left" ? -34 : 34), y - 86, 12, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (traits.prop.shape === "ball") {
      ctx.beginPath();
      ctx.arc(x + (traits.prop.side === "left" ? -8 : 8), y + 6, layout.r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      return;
    }
    roundRect(ctx, x - 18, y - 8, 36, 42, 8);
    ctx.fill();
    ctx.stroke();
  }

  function drawAccessories(ctx, layout, traits) {
    (traits.accessories || []).forEach(function (item) {
      if (item.type === "glasses") drawGlasses(ctx, layout, item.color);
      if (item.type === "hat") drawHat(ctx, layout, item.color);
      if (item.type === "bow") drawBow(ctx, layout, item.color);
    });
  }

  function mapPoint(layout, px, py) {
    var k = layout.size / VIEW;
    return {
      x: layout.cx - layout.size / 2 + px * k,
      y: layout.cy - layout.size / 2 + py * k
    };
  }

  function drawGlasses(ctx, layout, color) {
    var left = mapPoint(layout, 146, 176);
    var right = mapPoint(layout, 254, 176);
    var radius = 42 * (layout.size / VIEW);
    ctx.strokeStyle = rgb(color || { r: 42, g: 38, b: 36 });
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(left.x, left.y, radius * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(right.x, right.y, radius * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left.x + radius * 0.9, left.y);
    ctx.lineTo(right.x - radius * 0.9, right.y);
    ctx.stroke();
  }

  function drawHat(ctx, layout, color) {
    ctx.fillStyle = rgb(color);
    ctx.beginPath();
    ctx.ellipse(layout.cx, layout.cy - layout.r * 0.72, layout.r * 0.78, layout.r * 0.28, 0, Math.PI, 0);
    ctx.fill();
    roundRect(ctx, layout.cx - layout.r * 0.5, layout.cy - layout.r * 1.05, layout.r, layout.r * 0.42, 16);
    ctx.fill();
  }

  function drawBow(ctx, layout, color) {
    var x = layout.cx + layout.r * 0.72;
    var y = layout.cy - layout.r * 0.55;
    ctx.fillStyle = rgb(color);
    ctx.beginPath();
    ctx.ellipse(x - 14, y, 16, 10, -0.4, 0, Math.PI * 2);
    ctx.ellipse(x + 14, y, 16, 10, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawExpression(ctx, layout, traits) {
    if (traits.expression !== "open") return;
    var mouth = mapPoint(layout, 200, 236);
    ctx.fillStyle = "#6B4038";
    ctx.beginPath();
    ctx.ellipse(mouth.x, mouth.y + 4, 18 * (layout.size / VIEW) * 1.6, 12 * (layout.size / VIEW) * 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function mid(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function roundRect(ctx, x, y, w, h, radius) {
    var r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function rgb(c) { return "rgb(" + (c.r | 0) + "," + (c.g | 0) + "," + (c.b | 0) + ")"; }
  function shade(c, f) {
    return { r: clamp(c.r * f), g: clamp(c.g * f), b: clamp(c.b * f) };
  }
  function clamp(v) { return Math.max(0, Math.min(255, Math.round(v))); }
  function hueDistance(a, b) {
    function hue(c) {
      var rn = c.r / 255, gn = c.g / 255, bn = c.b / 255;
      var max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
      if (max === min) return 0;
      var d = max - min;
      var h;
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      return h * 60;
    }
    var d = Math.abs(hue(a) - hue(b));
    return Math.min(d, 360 - d);
  }

  return { draw: draw, loadBase: loadBase, layoutFor: layoutFor };
});
