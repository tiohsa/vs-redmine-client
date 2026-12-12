export const editingScript = String.raw`// ── Editing ────────────────────────────────────────────────────────────────
let editingKindFilter = 'all';
function editingKindLabel(kind){
  if(kind === 'ticket') return STRINGS.editingKindTicket;
  if(kind === 'newTicket') return STRINGS.editingKindNewTicket;
  return STRINGS.editingKindComment;
}
function editingKindClass(kind){
  if(kind === 'ticket') return 'editing-kind-ticket';
  if(kind === 'newTicket') return 'editing-kind-new-ticket';
  return 'editing-kind-comment';
}
function openEditingItem(item){
  if(!item) return;
  if(item.kind === 'ticket' && item.ticketId !== undefined){
    req('ticket.openEditor',{ticketId:item.ticketId});
    return;
  }
  if(item.kind === 'newTicket' && item.queueId && item.documentUri){
    req('ticket.openDraft',{queueId:item.queueId,documentUri:item.documentUri});
    return;
  }
  if(item.kind === 'comment' && item.ticketId !== undefined){
    if(item.commentId !== undefined){
      req('comment.edit',{ticketId:item.ticketId,commentId:item.commentId});
    } else {
      req('comment.openDraft',Object.assign({ticketId:item.ticketId}, item.documentUri ? {documentUri:item.documentUri} : {}));
    }
  }
}
document.querySelectorAll('[data-editing-filter]').forEach(function(button){
  button.addEventListener('click',function(){
    editingKindFilter=button.dataset.editingFilter || 'all';
    renderEditing();
  });
});
function renderEditing(){
  if(!state) return;
  const items=state.editing?.items || [];
  const total=state.editing?.totalCount ?? items.length;
  const badgeEl=document.getElementById('editing-badge');
  if(badgeEl){
    badgeEl.textContent=String(total);
    badgeEl.setAttribute('aria-label',String(total));
    badgeEl.classList.toggle('hidden',total === 0);
  }
  const countLabel=document.getElementById('editing-count-label');
  if(countLabel){
    countLabel.textContent=(STRINGS.editingCountLabel || STRINGS.tabEditing).replace('{0}',String(total));
  }
  document.querySelectorAll('[data-editing-filter]').forEach(function(button){
    button.setAttribute('aria-pressed',String(button.dataset.editingFilter === editingKindFilter));
  });
  const list=document.getElementById('editing-list');
  if(!list) return;
  const visible=editingKindFilter === 'all' ? items : items.filter(function(item){ return item.kind === editingKindFilter; });
  if(total === 0){
    list.innerHTML='<div class="state-msg" role="status">'+esc(STRINGS.noEditingItems)+'</div>';
    return;
  }
  if(visible.length === 0){
    list.innerHTML='<div class="state-msg" role="status">'+esc(STRINGS.noMatchingEditingItems)+'</div>';
    return;
  }
  list.innerHTML=visible.map(function(item){
    const kindText=editingKindLabel(item.kind);
    const kindCls=editingKindClass(item.kind);
    const detail=item.detail ? '<div class="editing-detail">'+esc(item.detail)+'</div>' : '';
    return '<div class="editing-card" role="listitem" tabindex="0" data-editing-id="'+esc(item.id)+'" data-editing-kind="'+esc(item.kind)+'">'
      +'<span class="editing-kind-tag '+kindCls+'">'+esc(kindText)+'</span>'
      +'<div class="editing-body"><div class="editing-label">'+esc(item.label)+'</div>'+detail+'</div>'
      +'</div>';
  }).join('');
  list.querySelectorAll('.editing-card').forEach(function(card){
    const item=visible.find(function(candidate){ return candidate.id === card.dataset.editingId; });
    card.addEventListener('click',function(){
      openEditingItem(item);
    });
    card.addEventListener('keydown',function(event){
      if(event.key === 'Enter' || event.key === ' '){
        event.preventDefault();
        openEditingItem(item);
      }
    });
  });
}
`;
