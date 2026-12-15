// Turns the header search into a Next.js-style popup: a small "Search docs  Ctrl K"
// button in the header that opens a centred search box over a blurred background.
//
// This does NOT replace the theme's search. It moves the theme's own search box
// (`.search`, with `#search-input` and `#search-results`) into a popup, so the index,
// matching and results are exactly the theme's. If this script does not run, the
// header keeps the normal search box.
(function () {
  "use strict";

  function init() {
    var search = document.querySelector("#main-header .search");
    var input = document.getElementById("search-input");
    var results = document.getElementById("search-results");
    if (!search || !input || !results) return;

    var root = document.documentElement;
    var header = search.parentNode;
    var isOpen = false;
    var lastFocus = null;
    var isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || "");
    var keyLabel = isMac ? "\u2318 K" : "Ctrl K";

    // ---- The button in the header ------------------------------------------------
    var slot = document.createElement("div");
    slot.className = "us-search-slot";

    var trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "us-search-trigger";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML =
      '<svg viewBox="0 0 24 24" class="us-st-icon" aria-hidden="true"><use xlink:href="#svg-search"></use></svg>' +
      '<span class="us-st-text">Search docs</span>' +
      "<kbd>" + keyLabel + "</kbd>";
    slot.appendChild(trigger);
    header.insertBefore(slot, search);

    // ---- The popup -----------------------------------------------------------------
    var modal = document.createElement("div");
    modal.className = "us-sm";

    var backdrop = document.createElement("div");
    backdrop.className = "us-sm-backdrop";

    var panel = document.createElement("div");
    panel.className = "us-sm-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "Search the docs");

    var foot = document.createElement("div");
    foot.className = "us-sm-foot";
    foot.innerHTML =
      "<span><kbd>\u2191</kbd><kbd>\u2193</kbd> to move</span>" +
      "<span><kbd>\u21B5</kbd> to open</span>" +
      "<span><kbd>Esc</kbd> to close</span>";

    panel.appendChild(search); // the theme's own search box
    panel.appendChild(foot);
    modal.appendChild(backdrop);
    modal.appendChild(panel);
    document.body.appendChild(modal);

    // The theme reads `evt.relatedTarget.id` when focus leaves the search, which throws
    // if focus went nowhere (for example a click on empty space in the popup).
    function guardFocusOut(e) {
      if (!e.relatedTarget) e.stopImmediatePropagation();
    }
    input.addEventListener("focusout", guardFocusOut, true);
    results.addEventListener("focusout", guardFocusOut, true);

    // ---- Open and close --------------------------------------------------------------
    function open() {
      if (isOpen) return;
      isOpen = true;
      lastFocus = document.activeElement;
      root.classList.add("us-search-open");
      trigger.setAttribute("aria-expanded", "true");
      input.focus();
      input.select();
    }

    function close(skipRefocus) {
      if (!isOpen) return;
      isOpen = false;
      root.classList.remove("us-search-open");
      trigger.setAttribute("aria-expanded", "false");
      if (input.value !== "") {
        // Let the theme clear its results and its own "search active" state.
        input.value = "";
        input.dispatchEvent(new Event("keyup"));
      }
      if (!skipRefocus && lastFocus && typeof lastFocus.focus === "function") {
        lastFocus.focus();
      }
    }

    trigger.addEventListener("click", open);
    backdrop.addEventListener("click", function () {
      close();
    });

    // Clicks inside the popup must not reach the theme's "click anywhere to hide the
    // results" handler. A click on a result closes the popup (the page may not reload
    // when the result is on the current page).
    panel.addEventListener("click", function (e) {
      e.stopPropagation();
      var link = e.target.closest ? e.target.closest("a") : null;
      if (link) {
        setTimeout(function () {
          close(true);
        }, 0);
      }
    });

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (isOpen) close();
        else open();
        return;
      }
      if (isOpen && e.key === "Escape") {
        e.preventDefault();
        close();
      }
    });

    // Keep keyboard focus inside the popup while it is open.
    document.addEventListener("focusin", function (e) {
      if (isOpen && !modal.contains(e.target)) input.focus();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
