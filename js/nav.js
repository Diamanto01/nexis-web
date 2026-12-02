import { state, emit } from './state.js';
import { dmEntry, dmIdFor, unhide } from './dms.js';

export function navigate(view) {
  state.view = view;
  emit('view', view);
}

export function openFriends(tab) {
  navigate({ name: 'friends', tab: tab || (state.view.name === 'friends' ? state.view.tab : 'online') });
}

export function openDmWith(userId) {
  if (!state.me || userId === state.me.id) return;
  const dmId = dmIdFor(state.me.id, userId);
  dmEntry(dmId, userId);
  unhide(dmId);
  navigate({ name: 'dm', dmId });
  emit('dm', dmId);
}

export function openDm(dmId) {
  dmEntry(dmId);
  unhide(dmId);
  navigate({ name: 'dm', dmId });
}
