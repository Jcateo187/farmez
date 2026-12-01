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
      
        if (_real) return _real[prop];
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
          Promise.resolve(fn.apply(_real, item.args)).then(item.resolve).catch(item.reject);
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
