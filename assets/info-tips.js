/* Compact, keyboard-accessible notes; works without a server or network. */
(function(){
 'use strict';
 let sequence=0;
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 window.AtlasInfoTip=function(label,text){const id='atlasInfoTip'+(++sequence);return `<span class="info-tip"><button type="button" class="info-tip-button" aria-label="${escape(label)}" aria-describedby="${id}" aria-expanded="false"><span aria-hidden="true">i</span></button><span id="${id}" class="info-tip-content" role="tooltip">${escape(text)}</span></span>`;};
 function close(tip,dismissed=false){tip.classList.remove('is-open');tip.classList.toggle('is-dismissed',dismissed);tip.querySelector('.info-tip-button').setAttribute('aria-expanded','false');}
 document.addEventListener('click',event=>{const button=event.target.closest('.info-tip-button');const tip=button?.closest('.info-tip');document.querySelectorAll('.info-tip.is-open').forEach(other=>{if(other!==tip)close(other,true);});if(!tip)return;const open=!tip.classList.contains('is-open');tip.classList.toggle('is-open',open);tip.classList.toggle('is-dismissed',!open);button.setAttribute('aria-expanded',String(open));});
 document.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const tips=[...document.querySelectorAll('.info-tip')].filter(t=>t.classList.contains('is-open')||t.contains(document.activeElement)||t.matches(':hover'));if(!tips.length)return;event.preventDefault();event.stopPropagation();tips.forEach(t=>close(t,true));},true);
 for(const type of ['pointerout','focusout'])document.addEventListener(type,event=>{const tip=event.target.closest('.info-tip');if(tip&&!tip.contains(event.relatedTarget))close(tip);});
})();
