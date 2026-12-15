// Builds the "On this page" list on the right of the page and highlights the
// section you are reading. It only adds an element and a class on <html>; if the
// script does not run, the page keeps its normal inline table of contents.
(function () {
  "use strict";

  function build() {
    var main = document.querySelector("#main-content main");
    if (!main) return;

    var heads = Array.prototype.filter.call(
      main.querySelectorAll("h2[id], h3[id]"),
      function (h) {
        return !h.classList.contains("no_toc") && h.textContent.trim() !== "";
      }
    );
    if (heads.length < 2) return;

    var nav = document.createElement("nav");
    nav.className = "us-otp";
    nav.setAttribute("aria-label", "On this page");

    var title = document.createElement("p");
    title.className = "us-otp-title";
    title.textContent = "On this page";
    nav.appendChild(title);

    var list = document.createElement("ul");
    var links = heads.map(function (h) {
      var li = document.createElement("li");
      if (h.tagName === "H3") li.className = "us-otp-l3";
      var a = document.createElement("a");
      a.href = "#" + h.id;
      a.textContent = h.textContent.trim();
      li.appendChild(a);
      list.appendChild(li);
      return a;
    });
    nav.appendChild(list);
    document.body.appendChild(nav);
    document.documentElement.classList.add("us-has-otp");

    var ticking = false;
    function update() {
      ticking = false;
      var current = 0;
      for (var i = 0; i < heads.length; i++) {
        if (heads[i].getBoundingClientRect().top <= 110) current = i;
        else break;
      }
      // At the very bottom, the last section is the one being read.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = heads.length - 1;
      }
      links.forEach(function (a, i) {
        if (i === current) {
          a.classList.add("is-active");
          a.setAttribute("aria-current", "true");
        } else {
          a.classList.remove("is-active");
          a.removeAttribute("aria-current");
        }
      });
    }
    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build);
  } else {
    build();
  }
})();
