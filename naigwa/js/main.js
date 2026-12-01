(function () {
  var fileInput = document.getElementById("file");
  var dropzone = document.getElementById("dropzone");
  var workspace = document.getElementById("workspace");
  var original = document.getElementById("original");
  var banner = document.getElementById("banner");
  var canvas = document.getElementById("result");
  var refused = document.getElementById("refused");
  var refusedCopy = document.getElementById("refused-copy");
  var traitsEl = document.getElementById("traits");
  var decide = document.getElementById("decide");
  var actions = document.getElementById("actions");
  var signalList = document.getElementById("signal-list");
  var current = null;
  var objectUrl = null;

  NaigwaRender.loadBase().catch(function () {
    setBanner("奶蛙底片没有载入，请通过本地网页服务打开这个页面。", "stop");
  });

  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    if (file) readFile(file);
    fileInput.value = "";
  });

  dropzone.addEventListener("dragover", function (event) {
    event.preventDefault();
    dropzone.classList.add("hot");
  });
  dropzone.addEventListener("dragleave", function () {
    dropzone.classList.remove("hot");
  });
  dropzone.addEventListener("drop", function (event) {
    event.preventDefault();
    dropzone.classList.remove("hot");
    var file = event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) readFile(file);
  });

  document.querySelectorAll("[data-sample]").forEach(function (button) {
    button.addEventListener("click", function () {
      loadUrl(button.getAttribute("data-sample")).then(function (image) {
        return run(image);
      }).catch(function () {
        setBanner("示例图没有载入。", "stop");
        workspace.classList.remove("hidden");
      });
    });
  });

  document.getElementById("btn-yes").addEventListener("click", function () {
    if (!current || !current.image) return;
    var forced = NaigwaDetect.analyze(current.analysisImage, { forceCharacter: true });
    current.result = forced;
    showResult(current.image, forced, true);
  });

  document.getElementById("btn-no").addEventListener("click", function () {
    showRefused("已按你的判断保留原图，没有换成奶蛙。", "stop");
    if (current) current.result = Object.assign({}, current.result, { verdict: "neither" });
    workspace.dataset.verdict = "neither";
  });

  document.getElementById("btn-undo").addEventListener("click", function () {
    showRefused("已改判为没有人物，奶蛙结果已撤下。", "stop");
    workspace.dataset.verdict = "neither";
  });

  document.getElementById("btn-save").addEventListener("click", function () {
    if (canvas.classList.contains("hidden")) return;
    var link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "奶蛙.png";
    link.click();
  });

  function readFile(file) {
    if (!file.type || file.type.indexOf("image/") !== 0) {
      workspace.classList.remove("hidden");
      setBanner("请上传图片文件。", "stop");
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    loadUrl(objectUrl).then(run).catch(function () {
      workspace.classList.remove("hidden");
      setBanner("这张图片读不出来，换一张试试。", "stop");
    });
  }

  function loadUrl(url) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = reject;
      image.src = url;
    });
  }

  function run(image) {
    workspace.classList.remove("hidden");
    original.src = image.src || "";
    if (!image.src) {
      original.src = paintPreview(image);
    }
    setBanner("正在看画面里有没有人物或角色…", "ask");
    return new Promise(function (resolve) {
      window.setTimeout(function () {
        var analysisImage = imageDataOf(image, 360);
        var result = NaigwaDetect.analyze(analysisImage);
        current = { image: image, analysisImage: analysisImage, result: result };
        window.__naigwa = current;
        showResult(image, result, false);
        resolve(result);
      }, 30);
    });
  }

  function showResult(image, result, forced) {
    renderSignals(result);
    workspace.dataset.verdict = result.verdict;
    if (result.verdict === "neither") {
      showRefused(result.reason, "stop");
      return;
    }
    if (result.verdict === "uncertain" && !forced) {
      canvas.classList.add("hidden");
      refused.classList.remove("hidden");
      refusedCopy.textContent = "还不能确定。确认有角色之后才会套到奶蛙上。";
      traitsEl.innerHTML = "";
      traitsEl.classList.add("hidden");
      actions.classList.add("hidden");
      decide.classList.remove("hidden");
      setBanner(result.reason, "ask");
      return;
    }
    decide.classList.add("hidden");
    refused.classList.add("hidden");
    canvas.classList.remove("hidden");
    NaigwaRender.draw(canvas, image, result.traits).then(function () {
      renderTraits(result.traits);
      actions.classList.remove("hidden");
      var lead = forced ? result.reason : (result.traits.labels.kind + "：" + result.reason);
      setBanner(lead, "ok");
    }).catch(function () {
      setBanner("奶蛙底片没有画出来。", "stop");
    });
  }

  function showRefused(text, tone) {
    canvas.classList.add("hidden");
    refused.classList.remove("hidden");
    refusedCopy.textContent = "奶蛙先待命。这张图不会被换成角色。";
    traitsEl.innerHTML = "";
    traitsEl.classList.add("hidden");
    actions.classList.add("hidden");
    decide.classList.add("hidden");
    setBanner(text, tone || "stop");
  }

  function renderTraits(traits) {
    var rows = [
      ["类型", traits.labels.kind],
      ["发型", traits.labels.hair],
      ["发色", swatch(traits.hairColor) + hex(traits.hairColor)],
      ["服装", traits.labels.outfit + " " + swatch(traits.outfitPrimary) + hex(traits.outfitPrimary) + " / " + swatch(traits.outfitSecondary) + hex(traits.outfitSecondary)],
      ["姿势", traits.labels.pose],
      ["表情", traits.labels.expression],
      ["配饰", traits.labels.accessories],
      ["手持", traits.labels.prop]
    ];
    traitsEl.innerHTML = rows.map(function (row) {
      return "<dt>" + row[0] + "</dt><dd>" + row[1] + "</dd>";
    }).join("");
    traitsEl.classList.remove("hidden");
  }

  function renderSignals(result) {
    var s = result.signals;
    signalList.innerHTML = [
      "结论：" + verdictText(s.verdict),
      "肤色占比：" + s.skin + "%",
      "面部得分：" + s.face,
      "头顶梦幻发色：" + s.fantasyHair + "%",
      "全图梦幻色：" + s.fantasyImage + "%",
      "风景色占比：" + s.nature + "%",
      "直立轮廓：" + (s.upright ? "有" : "没有")
    ].map(function (line) { return "<li>" + line + "</li>"; }).join("");
  }

  function verdictText(verdict) {
    if (verdict === "person") return "真人";
    if (verdict === "anime") return "动漫角色";
    if (verdict === "uncertain") return "不确定";
    return "无人物";
  }

  function setBanner(text, tone) {
    banner.className = "banner " + tone;
    banner.textContent = text;
  }

  function swatch(color) {
    return '<span class="swatch" style="background:' + hex(color) + '"></span>';
  }

  function hex(color) {
    function part(n) { return (n | 0).toString(16).padStart(2, "0"); }
    return "#" + part(color.r) + part(color.g) + part(color.b);
  }

  function imageDataOf(image, maxEdge) {
    var scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    var w = Math.max(1, Math.round(image.width * scale));
    var h = Math.max(1, Math.round(image.height * scale));
    var scratch = document.createElement("canvas");
    scratch.width = w;
    scratch.height = h;
    var ctx = scratch.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  function paintPreview(image) {
    var scratch = document.createElement("canvas");
    scratch.width = image.width;
    scratch.height = image.height;
    scratch.getContext("2d").drawImage(image, 0, 0);
    return scratch.toDataURL("image/png");
  }
})();
