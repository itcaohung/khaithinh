/* =========================================================
   KHẢI THỊNH — main.js
   Song ngữ VI/EN, menu mobile, nút lên đầu trang
   ========================================================= */

(function () {
  "use strict";

  var STORAGE_KEY = "kt-lang";

  /* ---------- Language switching ---------- */
  var lang = "vi";
  try { lang = localStorage.getItem(STORAGE_KEY) || "vi"; } catch (e) {}
  var langToggle = document.getElementById("langToggle");
  var langLabel = document.getElementById("langLabel");
  var langFlag = document.getElementById("langFlag");

  function applyLang(current) {
    document.querySelectorAll("[data-vi], [data-en]").forEach(function (el) {
      var vi = el.getAttribute("data-vi");
      var en = el.getAttribute("data-en");
      if (vi === null || en === null) return;
      var text = current === "vi" ? vi : en;
      if (el.querySelector("svg, img")) {
        // Có icon/ảnh bên trong: chỉ thay text node đầu tiên, giữ nguyên icon.
        for (var i = 0; i < el.childNodes.length; i++) {
          var node = el.childNodes[i];
          if (node.nodeType === 3 && node.textContent.trim()) {
            node.textContent = text + " ";
            return;
          }
        }
      } else if (el.children.length > 0) {
        el.textContent = text;
      } else {
        el.innerHTML = text;
      }
    });

    // Placeholder của ô nhập liệu
    document.querySelectorAll("[data-vi-ph], [data-en-ph]").forEach(function (el) {
      var ph = el.getAttribute(current === "vi" ? "data-vi-ph" : "data-en-ph");
      if (ph !== null) el.setAttribute("placeholder", ph);
    });

    document.documentElement.lang = current;
    if (langLabel) langLabel.textContent = current === "vi" ? "EN" : "VI";
    if (langFlag) langFlag.textContent = current === "vi" ? "🇬🇧" : "🇻🇳";
    if (langToggle) {
      langToggle.setAttribute("aria-label", current === "vi" ? "Switch to English" : "Chuyển sang tiếng Việt");
    }
  }

  if (langToggle) {
    langToggle.addEventListener("click", function () {
      lang = lang === "vi" ? "en" : "vi";
      try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
      applyLang(lang);
    });
  }

  applyLang(lang);

  /* ---------- Mobile navigation ---------- */
  var navToggle = document.getElementById("navToggle");
  var mainNav = document.getElementById("mainNav");
  var header = document.getElementById("header");

  function setNav(open) {
    if (!navToggle || !mainNav) return;
    navToggle.classList.toggle("open", open);
    mainNav.classList.toggle("open", open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  if (navToggle && mainNav) {
    navToggle.addEventListener("click", function () {
      setNav(!mainNav.classList.contains("open"));
    });

    // Đóng menu khi chọn một mục
    mainNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { setNav(false); });
    });

    // Đóng khi bấm ra ngoài header hoặc nhấn Esc
    document.addEventListener("click", function (e) {
      if (mainNav.classList.contains("open") && header && !header.contains(e.target)) setNav(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setNav(false);
    });

    // Về lại desktop thì reset trạng thái menu
    window.addEventListener("resize", function () {
      if (window.innerWidth > 1024) setNav(false);
    });
  }

  /* ---------- Back to top ---------- */
  var backToTop = document.getElementById("backToTop");
  if (backToTop) {
    window.addEventListener("scroll", function () {
      backToTop.classList.toggle("show", window.pageYOffset > 300);
    }, { passive: true });

    backToTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ---------- Footer year ---------- */
  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
})();
