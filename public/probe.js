'use strict';
const { name: probeName, parent: targetOrigin } = document.currentScript.dataset;
function notify(data) {
  window.parent.postMessage({ probeName, ...data }, targetOrigin);
}
document.addEventListener('securitypolicyviolation', (event) => {
  if (!event.isTrusted || event.disposition !== 'enforce') return;
  notify({ directive: event.effectiveDirective, uri: event.blockedURI });
});
if (probeName === 'sandbox') notify({ opaque: self.origin === 'null' });
if (probeName.endsWith('trusted-types') || probeName === 'require-trusted-types-for') {
  if (!self.trustedTypes) notify({ unsupported: true });
}
