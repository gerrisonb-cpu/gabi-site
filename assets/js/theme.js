/* Night reading / day mode for gabi.ph, plus the seasonal header logo.
   First-time visitors stay on the day (Paper) theme.
   A saved choice lives in localStorage under "gabi-theme" ("night" or "day").
   Each page also has a tiny blocking script in <head>, before the stylesheets,
   that sets data-theme="night" on <html> when that key is "night", so night
   mode does not flash white between pages. This file syncs the floating
   button and writes the choice when someone clicks it.
   Control: <button type="button" class="theme-toggle" data-theme-toggle>
   at the top of the bottom-right stack. The moon means switch to night;
   the sun means switch to day.
   Seasonal logos (SEASONAL_LOGOS, below) swap the header mark on a
   Philippine-time calendar, the way a Google Doodle does. Outside every
   window the standard logo is left as authored. ?logo=<id> forces one,
   and ?logo=default forces the standard mark. */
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

/* Seasonal header logos. Dates are inclusive calendar days in Asia/Manila
   (UTC+8). A window whose end falls earlier in the year than its start
   wraps New Year (Pasko runs 1 Dec through 6 Jan). Add the next season by
   appending an object; the first match wins. Filenames are resolved from
   the directory of the header logo already on the page, so the same file
   works at /, /weekly/, and deeper paths. prefers-reduced-motion uses
   fallback instead of the animation. */
var SEASONAL_LOGOS = [
  {
    id: "pasko",
    start: { month: 12, day: 1 },
    end: { month: 12, day: 31 },
    src: "gabi-logo-pasko-parol-animated.gif",
    fallback: "gabi-logo-pasko-parol.png",
    alt: "Green Action Brigade Inc. \u2014 Maligayang Pasko",
    title: "Green Action Brigade Inc. \u2014 Maligayang Pasko"
  }
];

function gabiManilaMonthDay(date) {
  try {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      month: "numeric",
      day: "numeric"
    }).formatToParts(date);
    var month = 0;
    var day = 0;
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].type === "month") month = Number(parts[i].value);
      if (parts[i].type === "day") day = Number(parts[i].value);
    }
    if (month && day) return month * 100 + day;
  } catch (e) {}
  var shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return (shifted.getUTCMonth() + 1) * 100 + shifted.getUTCDate();
}

function gabiInSeasonWindow(monthDay, season) {
  var start = season.start.month * 100 + season.start.day;
  var end = season.end.month * 100 + season.end.day;
  if (start <= end) return monthDay >= start && monthDay <= end;
  return monthDay >= start || monthDay <= end;
}

/* override "" uses the calendar. "default" keeps the standard logo.
   Any other value selects that id when it exists, otherwise the calendar. */
function gabiActiveSeason(list, monthDay, override) {
  var key = override ? String(override).toLowerCase() : "";
  if (key === "default") return null;
  var i;
  if (key) {
    for (i = 0; i < list.length; i++) {
      if (list[i].id === key) return list[i];
    }
  }
  for (i = 0; i < list.length; i++) {
    if (gabiInSeasonWindow(monthDay, list[i])) return list[i];
  }
  return null;
}

(function () {
  if (!document.querySelector) return;
  var img = document.querySelector(".brand img");
  if (!img || !SEASONAL_LOGOS.length) return;

  var override = "";
  try {
    override = new URLSearchParams(window.location.search).get("logo") || "";
  } catch (e) {}

  var season = gabiActiveSeason(SEASONAL_LOGOS, gabiManilaMonthDay(new Date()), override);
  if (!season) return;

  var picture = img.parentNode && img.parentNode.nodeName === "PICTURE" ? img.parentNode : null;
  var motionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  function fileFor(item) {
    if (motionQuery && motionQuery.matches && item.fallback) return item.fallback;
    return item.src;
  }

  function logoUrl(filename) {
    var src = img.getAttribute("src") || "";
    var slash = src.lastIndexOf("/");
    return (slash >= 0 ? src.slice(0, slash + 1) : "") + filename;
  }

  var chosen = fileFor(season);
  var url = logoUrl(chosen);
  var triedFallback = false;

  /* Lock the 96×110 slot before the doodle bytes arrive, and before first
     paint when this deferred script runs, so Night's logo plate padding
     does not flash and then collapse. */
  if (picture) {
    var sources = picture.getElementsByTagName("source");
    while (sources.length) picture.removeChild(sources[0]);
    picture.classList.add("is-seasonal");
  }
  // A standard density candidate would override the seasonal img.src.
  img.removeAttribute("srcset");
  img.setAttribute("width", "96");
  img.setAttribute("height", "96");
  img.alt = season.alt;
  if (season.title) img.setAttribute("title", season.title);
  img.setAttribute("data-seasonal", season.id);

  function useUrl(next) {
    if (img.getAttribute("src") !== next) img.src = next;
  }

  var loader = new Image();
  loader.onload = function () {
    useUrl(url);
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener("change", function () {
        var nextFile = fileFor(season);
        var nextUrl = logoUrl(nextFile);
        if (nextUrl === url) return;
        url = nextUrl;
        chosen = nextFile;
        useUrl(url);
      });
    }
  };
  loader.onerror = function () {
    if (triedFallback || !season.fallback || chosen === season.fallback) return;
    triedFallback = true;
    chosen = season.fallback;
    url = logoUrl(chosen);
    loader.src = url;
  };
  loader.src = url;
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    SEASONAL_LOGOS: SEASONAL_LOGOS,
    manilaMonthDay: gabiManilaMonthDay,
    activeSeason: gabiActiveSeason
  };
}
