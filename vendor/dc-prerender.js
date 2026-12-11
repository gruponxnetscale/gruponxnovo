/* SEO prerender handoff (tools/build.mjs).
   A página chega com o HTML pronto em #dc-prerender. Quando o runtime do Claude
   Design monta o React, removemos o pré-render e renderizamos de forma síncrona
   na mesma tarefa: o navegador não pinta nada no meio (sem piscar, sem IDs duplicados). */
(function () {
  var RD = window.ReactDOM;
  if (!RD || !RD.createRoot) return;
  var origCreateRoot = RD.createRoot;
  RD.createRoot = function (el, opts) {
    var root = origCreateRoot.call(RD, el, opts);
    var origRender = root.render;
    root.render = function (children) {
      var pre = document.getElementById('dc-prerender');
      if (!pre) return origRender.call(root, children);
      var y = window.scrollY;
      pre.parentNode.removeChild(pre);
      try {
        if (RD.flushSync) RD.flushSync(function () { origRender.call(root, children); });
        else origRender.call(root, children);
      } catch (e) {
        origRender.call(root, children);
      }
      if (y) window.scrollTo(0, y);
    };
    return root;
  };
})();
