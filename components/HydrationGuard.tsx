/**
 * HydrationGuard — neutralises browser-extension DOM tampering before React hydrates.
 *
 * Some extensions (Bitdefender TrafficLight / Anti-Tracker → `bis_skin_checked`,
 * `bis_register`, `bis_size`, `bis_id`; Kaspersky/other scanners → `__processed_<id>__`)
 * stamp marker attributes onto every element of the server-rendered HTML *before*
 * React hydrates. React then reports:
 *   "A tree hydrated but some attributes of the server rendered HTML didn't match…"
 * (React 19 / Next 15–16) or "Extra attributes from the server: bis_skin_checked"
 * (React 18 / Next 14).
 *
 * `suppressHydrationWarning` only works one level deep (it's already on <html>/<body>
 * for Grammarly, ColorZilla, etc.), so it cannot cover hundreds of nested <div>s.
 *
 * This tiny inline script runs synchronously at the top of <head>, so it starts
 * before extension content scripts and before React. It:
 *   1. strips any marker attributes that are already present,
 *   2. watches with a MutationObserver and strips new ones the moment they appear,
 *   3. disconnects 10s after `window.load`, once hydration is long finished, so it
 *      never runs for the rest of the session or fights the extension.
 *
 * It only removes attributes matching EXTENSION_ATTR (never app attributes), and it
 * is a pure server component with no client JS bundle cost.
 */

const GUARD_SCRIPT = `(function(){try{
var re=/^(bis_|__processed_)/;
function clean(el){var a=el.attributes;if(!a)return;for(var i=a.length-1;i>=0;i--){var n=a[i].name;if(re.test(n))el.removeAttribute(n);}}
function sweep(root){if(!root||root.nodeType!==1)return;clean(root);var all=root.getElementsByTagName('*');for(var i=0;i<all.length;i++)clean(all[i]);}
var mo=new MutationObserver(function(list){for(var i=0;i<list.length;i++){var m=list[i];
if(m.type==='attributes'){if(m.attributeName&&re.test(m.attributeName))m.target.removeAttribute(m.attributeName);}
else{for(var j=0;j<m.addedNodes.length;j++)sweep(m.addedNodes[j]);}}});
mo.observe(document.documentElement,{attributes:true,childList:true,subtree:true});
sweep(document.documentElement);
function stop(){setTimeout(function(){mo.disconnect();},10000);}
if(document.readyState==='complete')stop();else window.addEventListener('load',stop,{once:true});
}catch(e){}})();`;

export default function HydrationGuard() {
  return (
    <script
      id="trevea-hydration-guard"
      dangerouslySetInnerHTML={{ __html: GUARD_SCRIPT }}
    />
  );
}
