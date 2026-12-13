/* Night reading / day mode for gabi.ph.
   First-time visitors stay on the day (Paper) theme.
   A saved choice lives in localStorage under "gabi-theme" ("night" or "day").
   Each page also has a tiny blocking script in <head>, before the stylesheets,
   that sets data-theme="night" on <html> when that key is "night", so night
   mode does not flash white between pages. This file syncs the floating
   button and writes the choice when someone clicks it.
   Control: <button type="button" class="theme-toggle" data-theme-toggle>
   at the top of the bottom-right stack. The moon means switch to night;
   the sun means switch to day. */
(function () {
  var KEY = "gabi-theme";
  var NIGHT_BAR = "#171E1A";
  var DAY_BAR = "#066839";
  var root = document.documentElement;

  function night() {
    return root.getAttribute("data-theme") === "night";
  }

  function paint(on) {
    if (on) root.setAttribute("data-theme", "night");
    else root.removeAttribute("data-theme");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", on ? NIGHT_BAR : DAY_BAR);
    var label = on ? "Switch to Day reading mode" : "Switch to Night reading mode";
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", on ? "true" : "false");
      buttons[i].setAttribute("aria-label", label);
      buttons[i].setAttribute("title", label);
    }
  }

  paint(night());

  document.addEventListener("click", function (event) {
    var target = event.target;
    var btn = target && target.closest ? target.closest("[data-theme-toggle]") : null;
    if (!btn) return;
    var on = !night();
    try {
      localStorage.setItem(KEY, on ? "night" : "day");
    } catch (e) {}
    paint(on);
  });
})();
