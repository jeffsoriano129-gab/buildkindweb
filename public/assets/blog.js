/* =========================================================
   BuildKind Web — blog read counts (blog index + every post)
   Talks to the Worker at /api/views (see src/index.js).
   Markup:
     post page: <span class="post-views" data-views-post hidden>... <b data-views-count></b> ...</span>
     blog card: <span class="post-views" data-views-slug="<slug>" hidden>...</span>
   Counts stay hidden if the counter is unavailable.
   ========================================================= */
(function () {
  var API = '/api/views';
  var DAY = 24 * 60 * 60 * 1000;
  var fmt = function (n) { return n.toLocaleString('en-GB') + (n === 1 ? ' read' : ' reads'); };

  function show(el, n) {
    if (typeof n !== 'number') return;
    var target = el.querySelector('[data-views-count]') || el;
    target.textContent = fmt(n);
    el.hidden = false;
  }

  function get(url, opts) {
    return fetch(url, opts).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); });
  }

  // Post page: count this read (once per browser per post per day), then show the total.
  var post = document.querySelector('[data-views-post]');
  if (post) {
    var m = location.pathname.match(/^\/blog\/([a-z0-9-]+)\/?$/);
    if (m) {
      var slug = m[1], key = 'bkw-read:' + slug, last = 0;
      try { last = +localStorage.getItem(key) || 0; } catch (e) {}
      var counted = Date.now() - last < DAY;
      get(API + '/' + slug, { method: counted ? 'GET' : 'POST' })
        .then(function (d) {
          if (!counted) { try { localStorage.setItem(key, String(Date.now())); } catch (e) {} }
          show(post, d.views);
        })
        .catch(function () {});
    }
  }

  // Blog index: fetch every card's count in one request.
  var cards = document.querySelectorAll('[data-views-slug]');
  if (cards.length) {
    var slugs = Array.prototype.map.call(cards, function (el) { return el.getAttribute('data-views-slug'); });
    get(API + '?slugs=' + encodeURIComponent(slugs.join(',')))
      .then(function (d) {
        cards.forEach(function (el) { show(el, (d.views || {})[el.getAttribute('data-views-slug')]); });
      })
      .catch(function () {});
  }
})();
