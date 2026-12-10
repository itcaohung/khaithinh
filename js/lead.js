/* =========================================================
   KHẢI THỊNH — form "Liên hệ hợp tác" -> POST /api/lead
   ========================================================= */
(function () {
  "use strict";

  var form = document.getElementById("leadForm");
  if (!form) return;
  var statusEl = document.getElementById("leadStatus");
  var submitBtn = document.getElementById("leadSubmit");

  var HOTLINE = '<a href="tel:+84903674959">0903 674 959</a>';
  var ZALO = '<a href="https://zalo.me/0903674959" target="_blank" rel="noopener">Zalo</a>';

  var MSG = {
    vi: {
      sending: "Đang gửi…",
      ok: "Cảm ơn bạn! Khải Thịnh đã nhận được yêu cầu và sẽ liên hệ lại trong giờ làm việc.",
      invalid: "Vui lòng kiểm tra lại các ô được đánh dấu đỏ.",
      name: "Họ và tên",
      phone: "Số điện thoại hợp lệ",
      email: "Email hợp lệ",
      type: "Loại hình",
      need: "Cần bổ sung: ",
      rate: "Bạn vừa gửi một yêu cầu. Vui lòng đợi khoảng 1 phút rồi thử lại.",
      fail: "Chưa gửi được yêu cầu. Vui lòng gọi " + HOTLINE + " hoặc nhắn " + ZALO + " để được hỗ trợ ngay."
    },
    en: {
      sending: "Sending…",
      ok: "Thank you! Khai Thinh has received your request and will contact you during business hours.",
      invalid: "Please check the fields highlighted in red.",
      name: "Full name",
      phone: "Valid phone number",
      email: "Valid email",
      type: "Business type",
      need: "Missing: ",
      rate: "You just sent a request. Please wait about a minute and try again.",
      fail: "We couldn't send your request. Please call " + HOTLINE + " or message us on " + ZALO + "."
    }
  };

  function f(name) { return form.elements.namedItem(name); }

  function lang() {
    return document.documentElement.lang === "en" ? "en" : "vi";
  }
  function t(key) { return MSG[lang()][key]; }

  function setStatus(kind, html) {
    statusEl.className = "form-status" + (kind ? " " + kind : "");
    statusEl.innerHTML = html || "";
  }

  function setInvalid(el, bad) {
    // namedItem() trả về RadioNodeList với nhóm checkbox -> bỏ qua
    if (!el || typeof el.closest !== "function") return;
    var field = el.closest(".field");
    if (field) field.classList.toggle("invalid", bad);
    el.setAttribute("aria-invalid", bad ? "true" : "false");
  }
  function markInvalid(name, bad) { setInvalid(f(name), bad); }

  function collect() {
    var interests = [];
    form.querySelectorAll('input[name="interests"]:checked').forEach(function (c) { interests.push(c.value); });
    return {
      name: f("name").value.trim(),
      phone: f("phone").value.trim(),
      email: f("email").value.trim(),
      company: f("company").value.trim(),
      type: f("type").value,
      region: f("region").value.trim(),
      interests: interests,
      message: f("message").value.trim(),
      website: f("website").value,
      lang: lang()
    };
  }

  function validate(d) {
    var bad = [];
    if (d.name.length < 2) bad.push("name");
    var digits = d.phone.replace(/\D/g, "");
    if (digits.length < 9 || digits.length > 15 || !/^[+\d\s().-]+$/.test(d.phone)) bad.push("phone");
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) bad.push("email");
    if (!d.type) bad.push("type");
    ["name", "phone", "email", "type"].forEach(function (n) { markInvalid(n, bad.indexOf(n) >= 0); });
    return bad;
  }

  // Bỏ viền đỏ khi người dùng sửa lại ô
  function clearOnEdit(e) {
    if (e.target.classList && e.target.closest(".field.invalid")) setInvalid(e.target, false);
  }
  form.addEventListener("input", clearOnEdit);
  form.addEventListener("change", clearOnEdit);

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var data = collect();
    var bad = validate(data);
    if (bad.length) {
      var labels = bad.map(function (n) { return t(n); }).join(", ");
      setStatus("err", t("invalid") + " " + t("need") + labels + ".");
      var first = f(bad[0]);
      if (first) first.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = t("sending");
    setStatus("", "");

    fetch("/api/lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) { return { status: r.status, body: body }; });
      })
      .then(function (res) {
        if (res.status === 200 && res.body.ok) {
          form.reset();
          setStatus("ok", t("ok"));
        } else if (res.status === 429) {
          setStatus("err", t("rate"));
        } else if (res.status === 400 && res.body.fields) {
          res.body.fields.forEach(function (n) { markInvalid(n, true); });
          setStatus("err", t("invalid"));
        } else {
          setStatus("err", t("fail"));
        }
      })
      .catch(function () {
        setStatus("err", t("fail"));
      })
      .then(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = submitBtn.getAttribute("data-" + lang()) || submitBtn.textContent;
      });
  });
})();
