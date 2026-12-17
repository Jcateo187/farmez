/*  FarmEZ — Firebase API Shim (synchronous loader)
 *  This script loads BEFORE any other scripts.
 *  It creates a placeholder farmezAPI that queues calls
 *  until the real module-based API is ready.
 *
 *  Usage: Include this as a regular <script> before other scripts.
 *  Then include <script type="module" src="js/firebase-api-bridge.js"></script>
 */
(function() {
  if (window.farmezAPI) return; // already loaded

  var _queue = [];
  var _real = null;

  function createProxy() {
    return new Proxy({}, {
      get: function(target, prop) {
        // Prevent JavaScript from treating farmezAPI as a Promise
        if (prop === "then") return undefined;
        if (prop === "__isShim") return !_real;
        if (prop === "__isRealBridge") return Boolean(_real && _real.__isRealBridge);

        if (_real) return _real[prop];
        if (typeof prop === "string" && prop.indexOf("subscribe") === 0) {
          return function() {
            var args = Array.prototype.slice.call(arguments);
            var cancelled = false;
            var realUnsub = null;
            _queue.push({
              method: prop,
              args: args,
              isSubscribe: true,
              onSubscribed: function(unsub) {
                if (cancelled) {
                  if (typeof unsub === 'function') {
                    try { unsub(); } catch (e) { /* ignore */ }
                  }
                } else {
                  realUnsub = unsub;
                }
              },
              resolve: function() {},
              reject: function(err) { console.warn('[FarmEZ shim] subscribe failed:', prop, err); }
            });
            return function() {
              cancelled = true;
              if (typeof realUnsub === 'function') {
                try { realUnsub(); } catch (e) { /* ignore */ }
                realUnsub = null;
              }
            };
          };
        }
        return function() {
          var args = Array.prototype.slice.call(arguments);
          return new Promise(function(resolve, reject) {
            _queue.push({ method: prop, args: args, resolve: resolve, reject: reject });
          });
        };
      }
    });
  }

  window.farmezAPI = createProxy();

  window.addEventListener('farmezAPIReady', function() {
    _real = window.farmezAPI;
    console.log('🔥 Firebase API shim: flushing ' + _queue.length + ' queued calls');
    _queue.forEach(function(item) {
      try {
        var fn = _real[item.method];
        if (typeof fn === 'function') {
          var res = fn.apply(_real, item.args);
          if (item.isSubscribe) {
            if (typeof item.onSubscribed === 'function') item.onSubscribed(res);
          } else {
            Promise.resolve(res).then(item.resolve).catch(item.reject);
          }
        } else {
          item.reject(new Error('farmezAPI.' + item.method + ' is not a function'));
        }
      } catch(e) {
        item.reject(e);
      }
    });
    _queue = [];
  });
})();
