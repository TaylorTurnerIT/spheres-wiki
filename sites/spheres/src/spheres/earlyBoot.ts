// Spheres-specific early-boot inline script concatenated into Base.astro's single CSP-hashed script.
export const SPHERES_EARLY_BOOT_SCRIPT = String.raw`
      function bindSwap(flag, fn) {
        if (window[flag]) return;
        window[flag] = true;
        document.addEventListener('astro:before-swap', function(e) {
          var r = e && e.newDocument && e.newDocument.documentElement;
          if (r) fn(r);
        });
        document.addEventListener('astro:after-swap', function() { fn(); });
      }
      function applyStoredUnverifiedImports(r) {
        try {
          var root = r || document.documentElement;
          if (localStorage.getItem('pref:show-unverified-imports') === 'true') {
            root.dataset.unverifiedImports = 'on';
          } else {
            delete root.dataset.unverifiedImports;
          }
        } catch {}
      }
      applyStoredUnverifiedImports();
      bindSwap('__spheresUnverifiedImportsRuntime', applyStoredUnverifiedImports);
      function readsDrsHidden() {
        try {
          var raw = localStorage.getItem('pref:hidden-publishers');
          if (raw !== null) {
            var list = JSON.parse(raw);
            return Array.isArray(list) && list.indexOf('diamond-recreational-studios') !== -1;
          }
          // Legacy per-system keys until the preferences client migrates them.
          for (var i = 0; i < localStorage.length; i++) {
            var key = localStorage.key(i);
            if (key && /^pref:.*-polished$/.test(key) && localStorage.getItem(key) === 'false') {
              return true;
            }
          }
        } catch {}
        return false;
      }
      function applyStoredPowerEdition(r) {
        var root = r || document.documentElement;
        var edition = 'polished';
        try {
          var storedEdition = localStorage.getItem('pref:power-edition');
          if (
            storedEdition === 'original' ||
            (storedEdition === null &&
              localStorage.getItem('pref:power-original') === 'true')
          ) {
            edition = 'original';
          } else if (storedEdition === 'ultimate') {
            edition = 'ultimate';
          }
        } catch {}
        root.dataset.powerEdition = edition;
        if (readsDrsHidden()) root.dataset.drsHidden = 'true';
        else delete root.dataset.drsHidden;
      }
      applyStoredPowerEdition();
      bindSwap('__spheresPowerEditionRuntime', applyStoredPowerEdition);
`;
