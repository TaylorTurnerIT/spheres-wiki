// Spheres-specific early-boot inline script concatenated into Base.astro's single CSP-hashed script.
export const SPHERES_EARLY_BOOT_SCRIPT = String.raw`
      function applyStoredUnverifiedImports() {
        try {
          var root = document.documentElement;
          if (localStorage.getItem('pref:show-unverified-imports') === 'true') {
            root.dataset.unverifiedImports = 'on';
          } else {
            delete root.dataset.unverifiedImports;
          }
        } catch {}
      }
      applyStoredUnverifiedImports();
      if (!window.__spheresUnverifiedImportsRuntime) {
        window.__spheresUnverifiedImportsRuntime = true;
        document.addEventListener('astro:after-swap', applyStoredUnverifiedImports);
      }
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
      function applyStoredPowerEdition() {
        var root = document.documentElement;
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
      if (!window.__spheresPowerEditionRuntime) {
        window.__spheresPowerEditionRuntime = true;
        document.addEventListener('astro:after-swap', applyStoredPowerEdition);
      }
`;
