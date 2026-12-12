export const unsyncedScript = String.raw`// ── Unsynced ───────────────────────────────────────────────────────────────
const UNSYNCED_BADGE_META={
  queued:{kind:'queued',label:STRINGS.syncQueued,cls:'sync-queued',icon:'→'},
  recovery_pending:{kind:'review',label:STRINGS.syncRecoveryPending || STRINGS.syncReviewRequired || STRINGS.syncFailed,cls:'sync-review',icon:'△',requiresReview:true},
  commit_unknown:{kind:'review',label:STRINGS.syncOutcomeUnknown || STRINGS.syncReviewRequired || STRINGS.syncFailed,cls:'sync-review',icon:'△',requiresReview:true},
  conflict:{kind:'conflict',label:STRINGS.syncConflict,cls:'sync-conflict',icon:'△'},
  failed:{kind:'failed',label:STRINGS.syncFailed,cls:'sync-failed',icon:'×'},
};
const selectedQueueKeys=new Set();
const selectedPendingIds=new Set();
function resolveUnsyncedBadge(item){
  if(item?.inProgress) return {kind:'syncing',label:STRINGS.syncSyncing,cls:'sync-queued',icon:'→'};
  if(item?.lifecycle === 'commit_unknown') return UNSYNCED_BADGE_META.commit_unknown;
  if(item?.requiresReview === true) return UNSYNCED_BADGE_META.recovery_pending;
  const lifecycle=item && typeof item.lifecycle === 'string' ? item.lifecycle : 'queued';
  return UNSYNCED_BADGE_META[lifecycle] || UNSYNCED_BADGE_META.queued;
}
function unsyncedKindLabel(kind){ return kind === 'ticket' ? STRINGS.unsyncedKindTicket : kind === 'newTicket' ? STRINGS.unsyncedKindNewTicket : kind === 'comment' ? STRINGS.unsyncedKindComment : STRINGS.unsyncedKindFile; }
function isQueueItemSelectable(item){ return !(item?.inProgress || item?.requiresReview || item?.lifecycle === 'commit_unknown' || item?.lifecycle === 'recovery_pending'); }
function isLocalItemSelectable(item){ return item?.open === 'preview' && item?.canDiscard === true; }
function isQueueItemDiscardable(item){ return isQueueItemSelectable(item) && item?.discardMode !== 'none' && item?.canDiscard !== false; }
function extractTicketIdFromText(text){ const m=/#(\d+)/.exec(String(text || '')); return m ? Number(m[1]) : null; }
function clearUnsyncedSelection(){ selectedQueueKeys.clear(); selectedPendingIds.clear(); document.querySelectorAll('#unsynced-list .unsynced-select').forEach(function(cb){ cb.checked=false; }); updateUnsyncedBulkBar(); }
function pruneUnsyncedSelection(items, local){
  const validQueueKeys=new Set((items || []).filter(isQueueItemSelectable).map(function(item){ return JSON.stringify(item.key); }));
  Array.from(selectedQueueKeys).forEach(function(key){ if(!validQueueKeys.has(key)) selectedQueueKeys.delete(key); });
  const validPendingIds=new Set((local || []).filter(isLocalItemSelectable).map(function(item){ return item.id; }));
  Array.from(selectedPendingIds).forEach(function(id){ if(!validPendingIds.has(id)) selectedPendingIds.delete(id); });
}
function updateUnsyncedBulkBar(){
  const bar=document.getElementById('unsynced-bulk-bar');
  if(!bar) return;
  const items=(state?.unsynced?.items || []);
  const local=(state?.unsynced?.localChanges || []);
  const selectableQueue=items.filter(isQueueItemSelectable);
  const selectableLocal=local.filter(isLocalItemSelectable);
  const totalSelectable=selectableQueue.length+selectableLocal.length;
  bar.classList.toggle('hidden', totalSelectable === 0);
  const totalSelected=selectedQueueKeys.size+selectedPendingIds.size;
  const selectAll=document.getElementById('unsynced-select-all');
  const busy=typeof activeSyncRequests !== 'undefined' && activeSyncRequests.size > 0;
  if(selectAll){
    selectAll.disabled=busy || totalSelectable === 0;
    selectAll.checked=totalSelectable > 0 && totalSelected === totalSelectable;
    selectAll.indeterminate=totalSelected > 0 && totalSelected < totalSelectable;
  }
  const countEl=document.getElementById('unsynced-selected-count');
  if(countEl){
    countEl.textContent=totalSelected > 0 ? (STRINGS.selectedCount || '{0}').replace('{0}', String(totalSelected)) : '';
  }
  const syncableSelected=items.filter(function(item){ return selectedQueueKeys.has(JSON.stringify(item.key)) && isQueueItemSelectable(item) && item.canSync !== false; });
  const discardableSelectedCount=items.filter(function(item){ return selectedQueueKeys.has(JSON.stringify(item.key)) && isQueueItemDiscardable(item); }).length + selectedPendingIds.size;
  const syncSelectedBtn=document.getElementById('sync-selected-btn');
  if(syncSelectedBtn){ syncSelectedBtn.disabled=busy || syncableSelected.length === 0; }
  const discardSelectedBtn=document.getElementById('discard-selected-btn');
  if(discardSelectedBtn){ discardSelectedBtn.disabled=busy || discardableSelectedCount === 0; }
}
let abandonedVisible=false;
function renderAbandoned(){
  const items=state.unsynced.abandonedItems || [];
  const toggle=document.getElementById('abandoned-toggle');
  const list=document.getElementById('abandoned-list');
  toggle.classList.toggle('hidden',items.length === 0);
  toggle.setAttribute('aria-expanded',String(abandonedVisible));
  toggle.textContent=(abandonedVisible ? STRINGS.hideAbandoned : STRINGS.showAbandoned)+' · '+STRINGS.abandonedCount.replace('{0}',String(items.length));
  toggle.onclick=function(){ abandonedVisible=!abandonedVisible; renderAbandoned(); updateSyncButtonStates(); };
  const removeAll=document.getElementById('forget-all-abandoned-btn');
  removeAll.classList.toggle('hidden',items.length === 0);
  removeAll.onclick=function(){ req('unsynced.forgetAllAbandoned'); };
  list.classList.toggle('hidden',!abandonedVisible || items.length === 0);
  list.innerHTML=abandonedVisible ? items.map(function(item){ const start=item.key.kind === 'ticket' && !(state.unsynced.items || []).some(function(active){ return active.key.kind === 'ticket' && active.key.ticketId === item.key.ticketId; }) ? '<button class="btn btn-secondary" type="button" data-start-ticket="'+esc(item.key.ticketId)+'">'+esc(STRINGS.startNewTicketEdit)+'</button>' : ''; const key=safeJson(item.key); const remove='<button class="btn btn-secondary btn-danger" type="button" data-forget-key="'+key+'">'+esc(STRINGS.deleteRetainedRecord)+'</button>'; return '<div class="unsynced-card unsynced-card-abandoned" role="listitem"><span class="unsynced-kind-label">'+esc(unsyncedKindLabel(item.key.kind))+'</span><div class="unsynced-body"><div class="unsynced-label">'+esc(item.label)+'</div><div class="unsynced-detail">'+esc(item.detail || '')+'</div><details><summary>'+esc(STRINGS.processingRecord)+'</summary><pre>'+esc(item.processingRecord || '')+'</pre></details>'+start+remove+'</div></div>'; }).join('') : '';
  list.querySelectorAll('[data-start-ticket]').forEach(function(button){ button.addEventListener('click',function(){ req('unsynced.startNewTicketEdit',{ticketId:Number(button.getAttribute('data-start-ticket'))}); }); });
  list.querySelectorAll('[data-forget-key]').forEach(function(button){ button.addEventListener('click',function(){ try { req('unsynced.forgetAbandoned',{key:JSON.parse(button.getAttribute('data-forget-key'))}); } catch {} }); });
}
function renderUnsynced(){
  if(!state) return; renderAbandoned(); const items=state.unsynced.items || []; const local=state.unsynced.localChanges || []; const count=state.unsynced.totalCount || 0; const tabBadge=document.getElementById('unsynced-badge'); tabBadge.textContent=String(count); tabBadge.setAttribute('aria-label',String(count)); tabBadge.classList.toggle('hidden',count === 0);
  pruneUnsyncedSelection(items, local);
  const countLabel=document.getElementById('unsynced-count-label'); countLabel.textContent=(STRINGS.unsyncedCountLabel || STRINGS.tabUnsynced).replace('{0}',String(count)); const syncAll=document.getElementById('sync-all-btn'); const requiresReview=items.some(function(item){ return item.requiresReview || item.lifecycle === 'commit_unknown' || item.lifecycle === 'recovery_pending'; }); syncAll.classList.toggle('hidden',items.length === 0 || requiresReview); syncAll.onclick=function(){ req('unsynced.syncAll'); };
  const queued=items.filter(function(item){ return resolveUnsyncedBadge(item).kind === 'queued'; }).length; const review=items.filter(function(item){ return resolveUnsyncedBadge(item).kind === 'review'; }).length; const conflict=items.filter(function(item){ return resolveUnsyncedBadge(item).kind === 'conflict'; }).length; const failed=items.filter(function(item){ return resolveUnsyncedBadge(item).kind === 'failed'; }).length; const summary=document.getElementById('unsynced-summary'); summary.innerHTML=(review ? '<span class="summary-badge">'+esc(STRINGS.syncReviewRequired || STRINGS.syncFailed)+' <strong>'+review+'</strong></span>' : '')+(queued ? '<span class="summary-badge">'+esc(STRINGS.syncQueued)+' <strong>'+queued+'</strong></span>' : '')+(conflict ? '<span class="summary-badge">'+esc(STRINGS.syncConflict)+' <strong>'+conflict+'</strong></span>' : '')+(failed ? '<span class="summary-badge">'+esc(STRINGS.syncFailed)+' <strong>'+failed+'</strong></span>' : '');
  const list=document.getElementById('unsynced-list');
  const ordered=items.slice().sort(function(a,b){ return Number(resolveUnsyncedBadge(b).kind === 'review')-Number(resolveUnsyncedBadge(a).kind === 'review'); });
  const queuedTicketIds=new Set(items.map(function(item){ return item.key?.ticketId; }).filter(function(id){ return typeof id === 'number'; }));
  list.innerHTML=ordered.map(function(item,index){
    const status=resolveUnsyncedBadge(item);
    const detail=item.detail || '';
    const kindText=unsyncedKindLabel(item.key.kind);
    const fullTooltip=[kindText+': '+item.label, detail, status.label].filter(Boolean).join(' · ');
    const group=index === 0 || resolveUnsyncedBadge(ordered[index-1]).kind === 'review' && status.kind !== 'review' ? '<h3 class="unsynced-group-title">'+esc(status.kind === 'review' ? STRINGS.syncReviewRequired : STRINGS.tabUnsynced)+'</h3>' : '';
    const serializedKey=JSON.stringify(item.key);
    const selectable=isQueueItemSelectable(item);
    const selectAria=(STRINGS.selectUnsyncedItem || '{0}').replace('{0}', item.label);
    const checkbox='<input class="unsynced-select" type="checkbox" data-unsynced-action="select" aria-label="'+esc(selectAria)+'"'+(selectable ? ' data-select-queue-key="'+esc(serializedKey)+'"'+(selectedQueueKeys.has(serializedKey) ? ' checked' : '') : ' disabled data-policy-disabled="true" title="'+esc(STRINGS.selectionUnavailableReason)+'"')+'>';
    const open=item.documentUri ? '<button class="btn btn-secondary unsynced-icon-btn" type="button" data-unsynced-action="open" data-uri="'+esc(item.documentUri)+'" title="'+esc(STRINGS.openInEditor)+'" aria-label="'+esc(STRINGS.openInEditor)+'">'+actionIcon('open')+'</button>' : '';
    const discardsLaterChanges=item.discardMode === 'nextIntent';
    const discardLabel=discardsLaterChanges ? STRINGS.discardLaterChangesAction : STRINGS.discardAction;
    const discardTitle=discardsLaterChanges ? STRINGS.discardLaterChangesTitle : STRINGS.discardTitle;
    const discardDisabled=item.discardMode === 'none' || item.canDiscard === false;
    const discard='<button class="btn btn-secondary btn-danger unsynced-icon-btn" type="button" data-unsynced-action="discard" aria-label="'+esc(discardLabel)+'" '+(discardDisabled ? 'disabled data-policy-disabled="true" aria-describedby="discard-reason-'+index+'" title="'+esc(STRINGS.discardUnavailableReason)+'"' : 'data-discard-key="'+safeJson(item.key)+'" title="'+esc(discardTitle)+'"')+'>'+actionIcon('delete')+'</button>';
    const actionLabel=item.canRetrySync ? STRINGS.retrySync : status.requiresReview ? STRINGS.resolveRecovery : STRINGS.syncToRedmine;
    const sync='<button class="btn btn-primary unsynced-icon-btn" type="button" data-unsynced-action="sync" aria-label="'+esc(actionLabel)+'" '+(item.canSync === false ? 'disabled data-policy-disabled="true" aria-describedby="sync-reason-'+index+'"' : 'data-sync-key="'+safeJson(item.key)+'"')+' title="'+esc(status.requiresReview ? STRINGS.resolveRecoveryTooltip : actionLabel)+'">'+actionIcon('sync')+'</button>';
    const abandon='<button class="btn btn-secondary btn-danger unsynced-icon-btn" type="button" data-unsynced-action="abandon" data-abandon-key="'+safeJson(item.key)+'" title="'+esc(STRINGS.abandonAction)+'" aria-label="'+esc(STRINGS.abandonAction)+'">'+actionIcon('abandon')+'</button>';
    const reasons=(discardDisabled ? '<span class="sr-only" id="discard-reason-'+index+'">'+esc(STRINGS.discardUnavailableReason)+'</span>' : '')+(item.canSync === false ? '<span class="sr-only" id="sync-reason-'+index+'">'+esc(STRINGS.syncUnavailableReason)+'</span>' : '');
    return group+'<div class="unsynced-card" role="listitem" tabindex="-1" data-sync-in-progress="'+String(!!item.inProgress)+'" data-pending-focus="'+esc((item.pendingFocusIds || []).join(' '))+'" data-queue-key="'+safeJson(item.key)+'">'+checkbox+'<div class="unsynced-state" title="'+esc(status.label)+'">'+badge(status.label,status.cls,status.icon)+'</div><div class="unsynced-body" title="'+esc(fullTooltip)+'"><div class="unsynced-label"><span class="unsynced-kind-tag">'+esc(kindText)+'</span> '+esc(item.label)+'</div></div><div class="unsynced-actions">'+sync+open+discard+abandon+'</div>'+reasons+'</div>';
  }).join('') + renderLocalPendingChanges(local, queuedTicketIds);
  const selectAll=document.getElementById('unsynced-select-all');
  if(selectAll){
    selectAll.onchange=function(){
      if(selectAll.checked){
        items.filter(isQueueItemSelectable).forEach(function(item){ selectedQueueKeys.add(JSON.stringify(item.key)); });
        local.filter(isLocalItemSelectable).forEach(function(item){ selectedPendingIds.add(item.id); });
      } else {
        selectedQueueKeys.clear();
        selectedPendingIds.clear();
      }
      list.querySelectorAll('.unsynced-select:not(:disabled)').forEach(function(cb){ cb.checked=selectAll.checked; });
      updateUnsyncedBulkBar();
    };
  }
  const syncSelectedBtn=document.getElementById('sync-selected-btn');
  if(syncSelectedBtn){
    syncSelectedBtn.onclick=function(){
      const keys=items.filter(function(item){ return selectedQueueKeys.has(JSON.stringify(item.key)) && isQueueItemSelectable(item) && item.canSync !== false; }).map(function(item){ return item.key; });
      if(keys.length) req('unsynced.syncSelected', { keys: keys });
    };
  }
  const discardSelectedBtn=document.getElementById('discard-selected-btn');
  if(discardSelectedBtn){
    discardSelectedBtn.onclick=function(){
      const keys=items.filter(function(item){ return selectedQueueKeys.has(JSON.stringify(item.key)) && isQueueItemDiscardable(item); }).map(function(item){ return item.key; });
      const pendingItemIds=local.filter(function(item){ return selectedPendingIds.has(item.id) && isLocalItemSelectable(item); }).map(function(item){ return item.id; });
      if(keys.length + pendingItemIds.length) req('unsynced.discardSelected', { keys: keys, pendingItemIds: pendingItemIds });
    };
  }
  list.querySelectorAll('[data-select-queue-key]').forEach(function(cb){ cb.addEventListener('change',function(){ const key=cb.getAttribute('data-select-queue-key'); if(cb.checked) selectedQueueKeys.add(key); else selectedQueueKeys.delete(key); updateUnsyncedBulkBar(); }); });
  list.querySelectorAll('[data-select-pending-id]').forEach(function(cb){ cb.addEventListener('change',function(){ const id=cb.getAttribute('data-select-pending-id'); if(cb.checked) selectedPendingIds.add(id); else selectedPendingIds.delete(id); updateUnsyncedBulkBar(); }); });
  list.querySelectorAll('[data-abandon-key]').forEach(function(button){ button.addEventListener('click',function(){ req('unsynced.abandonOne',{key:JSON.parse(button.getAttribute('data-abandon-key'))}); }); });
  list.querySelectorAll('[data-uri]').forEach(function(button){ button.addEventListener('click',function(){ req('unsynced.openLocalFile',{documentUri:button.dataset.uri}); }); });
  list.querySelectorAll('[data-discard-key]').forEach(function(button){ button.addEventListener('click',function(){ try { req('unsynced.discardOne',{key:JSON.parse(button.getAttribute('data-discard-key'))}); } catch {} }); });
  list.querySelectorAll('[data-sync-key]').forEach(function(button){ button.addEventListener('click',function(){ try { req('unsynced.syncOne',{key:JSON.parse(button.getAttribute('data-sync-key'))}); } catch {} }); });
  list.querySelectorAll('[data-pending-id]').forEach(function(button){ button.addEventListener('click',function(){ req('unsynced.openPendingChange',{itemId:button.dataset.pendingId}); }); });
  list.querySelectorAll('[data-discard-pending-id]').forEach(function(button){ button.addEventListener('click',function(){ req('unsynced.discardPendingChange',{itemId:button.dataset.discardPendingId}); }); });
  updateUnsyncedBulkBar();
  updateSyncButtonStates();
}

function renderLocalPendingChanges(items, queuedTicketIds){
  if(!items.length) return '';
  return '<h3 class="unsynced-group-title">'+esc(STRINGS.localPendingChanges)+'</h3>'+items.map(function(item){
    const selectable=isLocalItemSelectable(item);
    const selectAria=(STRINGS.selectUnsyncedItem || '{0}').replace('{0}', item.label);
    const checkbox='<input class="unsynced-select" type="checkbox" data-unsynced-action="select" aria-label="'+esc(selectAria)+'"'+(selectable ? ' data-select-pending-id="'+esc(item.id)+'"'+(selectedPendingIds.has(item.id) ? ' checked' : '') : ' disabled data-policy-disabled="true" title="'+esc(STRINGS.selectionUnavailableReason)+'"')+'>';
    const openLabel=item.open === 'editor' ? STRINGS.openInEditor : STRINGS.openPendingPreview;
    const open=item.open ? '<button class="btn btn-secondary unsynced-icon-btn" type="button" data-unsynced-action="open" data-pending-id="'+esc(item.id)+'" title="'+esc(openLabel)+'" aria-label="'+esc(openLabel)+'">'+actionIcon('open')+'</button>' : '';
    const discard=selectable ? '<button class="btn btn-secondary btn-danger unsynced-icon-btn" type="button" data-unsynced-action="discard-pending" data-discard-pending-id="'+esc(item.id)+'" title="'+esc(STRINGS.discardPendingDraft)+'" aria-label="'+esc(STRINGS.discardPendingDraft)+'">'+actionIcon('delete')+'</button>' : '';
    const summaryText=[item.detail, item.label].filter(Boolean).join(' · ');
    const fullTooltip=[item.label, item.detail, item.reason].filter(Boolean).join(' · ');
    const ticketId=extractTicketIdFromText(item.detail);
    const relatedAttr=ticketId !== null && queuedTicketIds?.has(ticketId) ? ' data-related-ticket="'+ticketId+'"' : '';
    const reasonHidden=item.reason ? '<span class="sr-only">'+esc(item.reason)+'</span>' : '';
    return '<div class="unsynced-card unsynced-card-local" role="listitem" tabindex="-1"'+relatedAttr+' data-pending-focus="'+esc(item.focusIds.join(' '))+'"><span class="unsynced-local-select">'+checkbox+'</span><div class="unsynced-body" title="'+esc(fullTooltip)+'"><div class="unsynced-label">'+esc(summaryText)+'</div>'+reasonHidden+'</div><div class="unsynced-actions">'+open+discard+'</div></div>';
  }).join('');
}

function revealUnsyncedItems(focusIds){
  closeProjectPicker(false); closeLayoutPopover(); closeTicketActionMenus();
  if(!filterDialog.classList.contains('hidden')) closeFilterDialog();
  activateTab('unsynced');
  const cards=Array.from(document.querySelectorAll('#unsynced-list .unsynced-card'));
  const match=cards.find(function(card){ return card.dataset.pendingFocus.split(' ').some(function(id){ return focusIds.includes(id); }); });
  const target=match || document.getElementById('unsynced-list');
  target.focus();
  if(match) match.scrollIntoView({block:'nearest'});
}

`;