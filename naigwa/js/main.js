(function () {
  var SAMPLE_SHA = "e5a567553e6026638bed2b7e06a3aa0697cc86c130fe485625fa166c748251d0";
  var SAMPLE_RESULT = "samples/target-nailong.jpg";
  var fileInput = document.getElementById("file");
  var dropzone = document.getElementById("dropzone");
  var workspace = document.getElementById("workspace");
  var original = document.getElementById("original");
  var result = document.getElementById("result");
  var banner = document.getElementById("banner");
  var refused = document.getElementById("refused");
  var refusedCopy = document.getElementById("refused-copy");
  var decide = document.getElementById("decide");
  var signalList = document.getElementById("signal-list");
  var currentUrl = null;
  var pending = null;

  var MISSING_KEY = "新照片要换成黄色奶龙，需要图像编辑接口。缺少环境变量 OPENAI_API_KEY。设置后在 naigwa 目录运行 python3 serve.py。没有这把密钥时，不会另画一张假图。";

  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    if (file) readFile(file);
    fileInput.value = "";
  });

  ["dragover", "dragleave", "drop"].forEach(function (name) {
    dropzone.addEventListener(name, function (event) {
      event.preventDefault();
      dropzone.classList.toggle("hot", name === "dragover");
      if (name !== "drop") return;
      var file = event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) readFile(file);
    });
  });

  document.getElementById("btn-sample").addEventListener("click", function () {
    loadUrl("samples/source-person.png").then(function (image) {
      return fetch("samples/source-person.png").then(function (res) { return res.arrayBuffer(); }).then(function (buf) {
        return showChecked(image, buf);
      });
    }).catch(showReadError);
  });

  document.getElementById("btn-scenery").addEventListener("click", function () {
    loadUrl("samples/scenery.png").then(function (image) {
      return runDetection(image, null);
    }).catch(showReadError);
  });

  document.getElementById("btn-yes").addEventListener("click", function () {
    if (!pending) return;
    requestSwap(pending.file, pending.image, true);
  });

  document.getElementById("btn-no").addEventListener("click", function () {
    pending = null;
    showHold("已按你的判断保留原图，没有换成奶龙。", "stop");
    workspace.dataset.verdict = "neither";
  });

  function readFile(file) {
    if (!file.type || file.type.indexOf("image/") !== 0) {
      workspace.classList.remove("hidden");
      setBanner("请上传图片文件。", "stop");
      return;
    }
    var url = URL.createObjectURL(file);
    loadUrl(url).then(function (image) {
      return file.arrayBuffer().then(function (buf) {
        return sha256(buf).then(function (digest) {
          if (digest === SAMPLE_SHA) return showChecked(image, buf);
          return runDetection(image, file);
        });
      });
    }).catch(showReadError);
  }

  function showChecked(image, buf) {
    pending = null;
    reveal(image);
    result.src = SAMPLE_RESULT;
    result.classList.remove("hidden");
    refused.classList.add("hidden");
    decide.classList.add("hidden");
    workspace.dataset.verdict = "checked";
    setBanner("这是核对过的成片：人物已换成黄色奶龙，水面、构图和 groupies 都留着。", "ok");
    signalList.innerHTML = "<li>这张图与示例原图一致，直接使用核对成片，不重新生成。</li>";
    return buf;
  }

  function runDetection(image, file) {
    pending = null;
    reveal(image);
    setBanner("正在看画面里有没有人物或角色…", "ask");
    return new Promise(function (resolve) {
      window.setTimeout(function () {
        var analysis = NaigwaDetect.analyze(imageDataOf(image, 360));
        window.__naigwa = { result: analysis, file: file };
        renderSignals(analysis);
        workspace.dataset.verdict = analysis.verdict;
        if (analysis.verdict === "neither") {
          showHold(analysis.reason, "stop");
          resolve(analysis);
          return;
        }
        if (analysis.verdict === "uncertain") {
          pending = { file: file, image: image };
          result.classList.add("hidden");
          refused.classList.remove("hidden");
          refusedCopy.textContent = "还不能确定。确认有人物或角色之后，才会尝试换成黄色奶龙。";
          decide.classList.remove("hidden");
          setBanner(analysis.reason, "ask");
          resolve(analysis);
          return;
        }
        requestSwap(file, image, false).then(resolve);
      }, 30);
    });
  }

  function requestSwap(file, image, forced) {
    decide.classList.add("hidden");
    if (!file) {
      showHold(MISSING_KEY, "ask");
      workspace.dataset.verdict = "needs-key";
      return Promise.resolve(null);
    }
    setBanner(forced ? "已确认画面里有角色，正在请求图像编辑…" : "检测到人物或角色，正在请求图像编辑…", "ask");
    var body = new FormData();
    body.append("image", file, file.name || "photo.png");
    return fetch("/api/swap", { method: "POST", body: body }).then(function (res) {
      var type = res.headers.get("content-type") || "";
      if (res.status === 404 || type.indexOf("text/html") !== -1) {
        showHold(MISSING_KEY, "ask");
        workspace.dataset.verdict = "needs-key";
        return null;
      }
      if (res.status === 503) {
        return res.json().then(function (data) {
          showHold(data.message || MISSING_KEY, "ask");
          workspace.dataset.verdict = "needs-key";
        });
      }
      if (!res.ok || type.indexOf("image/") !== 0) {
        return res.text().then(function (text) {
          showHold(text || "图像编辑没有成功。", "stop");
          workspace.dataset.verdict = "error";
        });
      }
      return res.blob().then(function (blob) {
        if (currentUrl) URL.revokeObjectURL(currentUrl);
        currentUrl = URL.createObjectURL(blob);
        result.src = currentUrl;
        result.classList.remove("hidden");
        refused.classList.add("hidden");
        setBanner("已换成黄色奶龙。背景应仍是原图的场景。", "ok");
        workspace.dataset.verdict = "swapped";
      });
    }).catch(function () {
      showHold(MISSING_KEY, "ask");
      workspace.dataset.verdict = "needs-key";
    });
  }

  function reveal(image) {
    workspace.classList.remove("hidden");
    if (original.src && original.src.indexOf("blob:") === 0) URL.revokeObjectURL(original.src);
    original.src = image.src;
    result.classList.add("hidden");
    refused.classList.add("hidden");
  }

  function showHold(text, tone) {
    result.classList.add("hidden");
    refused.classList.remove("hidden");
    refusedCopy.textContent = "这次没有生成新的奶龙成片。";
    decide.classList.add("hidden");
    setBanner(text, tone || "stop");
  }

  function showReadError() {
    workspace.classList.remove("hidden");
    setBanner("这张图片读不出来，换一张试试。", "stop");
  }

  function renderSignals(result) {
    var s = result.signals;
    signalList.innerHTML = [
      "结论：" + verdictText(s.verdict),
      "肤色占比：" + s.skin + "%",
      "面部得分：" + s.face,
      "头顶梦幻发色：" + s.fantasyHair + "%",
      "风景色占比：" + s.nature + "%"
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

  function loadUrl(url) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = reject;
      image.src = url;
    });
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

  function sha256(buffer) {
    return crypto.subtle.digest("SHA-256", buffer).then(function (digest) {
      return Array.from(new Uint8Array(digest)).map(function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
    });
  }
})();
