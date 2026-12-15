import { skills, roles, steps, initialState, restoreState, getStep, transition, filterSkills, slotTimestamp } from './demo-state.mjs';

const storageKey = 'skillswap-public-demo-v1';
const $ = selector => document.querySelector(selector);
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
let state = initialState();
let storageWorks = true;
try { state = restoreState(JSON.parse(sessionStorage.getItem(storageKey))); } catch { storageWorks = false; }
const requestedRole = new URLSearchParams(location.search).get('role');
let role = Object.hasOwn(roles, requestedRole) ? requestedRole : 'learner';
function save() {
  try { sessionStorage.setItem(storageKey, JSON.stringify(state)); storageWorks = true; } catch { storageWorks = false; }
  $('#storage-notice').hidden = storageWorks;
}
function announce(message, error = false) {
  const element = $('#message');
  element.textContent = message;
  element.className = `notice ${error ? 'error' : 'success'}`;
  element.hidden = false;
}
function setRole(next, focus = true) {
  role = Object.hasOwn(roles, next) ? next : 'learner';
  const address = new URL(location.href);
  address.searchParams.set('role', role);
  try { history.replaceState(null, '', address); } catch { /* Navigation is optional. */ }
  render();
  if (focus) $('#dashboard').focus({ preventScroll: true });
}
function futureSlot() { return new Date(Date.now() + 30 * 3600000).toISOString().slice(0, 16); }
function formatSlot(slot) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' }).format(slotTimestamp(slot));
}
function renderSkills() {
  const results = filterSkills($('#skill-search').value, $('#skill-category').value);
  $('#search-count').textContent = `${results.length} sample ${results.length === 1 ? 'skill' : 'skills'}`;
  $('#skill-grid').innerHTML = results.length ? results.map(skill => `<article class="skill-card"><div class="card-meta"><span class="category-tag">${escape(skill.category)}</span><span>${escape(skill.level)}</span></div><h3>${escape(skill.title)}</h3><p>${escape(skill.description)}</p><span class="skill-mentor">${escape(skill.mentor)} · Sample profile</span><button class="button secondary small" data-skill="${skill.id}" type="button">${state.status === null ? 'Try a sample booking' : 'View current demo'}</button></article>`).join('') : '<p class="empty">No sample skills match your search. Try another topic or category.</p>';
}
function renderGuide() {
  const step = getStep(state);
  $('#guide').innerHTML = `<h3>Your guided workflow</h3><p>${step} of 5 steps completed</p><progress value="${step}" max="5" aria-label="Workflow progress">${step}/5</progress><ol class="steps">${steps.map((item, index) => `<li class="${index < step ? 'done' : index === step ? 'current' : ''}" ${index === step ? 'aria-current="step"' : ''}><span class="step-indicator" aria-hidden="true">${index < step ? '✓' : index + 1}</span>${escape(item.title)}</li>`).join('')}</ol>${step < 5 ? `<div class="next-step"><strong>Next: ${escape(steps[step].title)}</strong><p>${escape(steps[step].help)}</p><button class="button small" type="button" data-continue="${steps[step].role}">${role === steps[step].role ? 'Show the next action' : `Continue as ${roles[steps[step].role]}`}</button></div>` : '<div class="next-step"><strong>All done. Nicely shared.</strong><p>You followed a session from its first request to a review and a badge.</p><button class="button secondary small" type="button" data-continue="learner">See the learner’s badge</button></div>'}`;
}
function bookingDetails(skill) {
  return `<h3>Booking DEMO-001</h3><dl class="booking-details"><dt>Skill</dt><dd>${escape(skill.title)}</dd><dt>Learner</dt><dd>Demo Learner</dd><dt>Mentor</dt><dd>${escape(skill.mentor)}</dd><dt>Session time</dt><dd>${escape(formatSlot(state.slot))} (Asia/Dhaka)</dd><dt>Status</dt><dd><span class="status ${state.status}">${state.status[0].toUpperCase() + state.status.slice(1)}</span></dd><dt>Payment</dt><dd>Waived · Sample session</dd></dl>`;
}
function renderDashboard() {
  const skill = skills.find(item => item.id === state.skillId);
  const titles = { learner: 'Your next learning moment', mentor: 'Your session inbox', admin: 'A view of the whole exchange' };
  let content = `<p class="eyebrow purple">Demo ${roles[role]} account</p><h2>${titles[role]}</h2>`;
  if (role === 'admin') content += `<div class="metrics"><div><strong>${state.status === null ? 0 : 1}</strong><span>Booking</span></div><div><strong>${state.rating === null ? 0 : 1}</strong><span>Review</span></div><div><strong>${state.badge ? 1 : 0}</strong><span>Badge awarded</span></div></div>`;
  if (state.status === null && role !== 'learner') {
    content += '<p class="empty">No sample bookings yet. Start as a learner to send the first request.</p><button class="button" type="button" data-continue="learner">Go to the learner view</button>';
  } else if (state.status === null) {
    content += `<p class="muted">Choose a skill and a time. Then see your request arrive in the mentor inbox.</p><form data-action="book"><div class="field"><label for="booking-skill">Sample skill</label><select id="booking-skill" name="skillId">${skills.map(item => `<option value="${item.id}" ${item.id === state.skillId ? 'selected' : ''}>${escape(item.title)}</option>`).join('')}</select></div><div class="field"><label for="session-slot">Session time (Asia/Dhaka)</label><input id="session-slot" type="datetime-local" name="slot" value="${futureSlot()}" required><small class="muted">Choose a future time in Bangladesh time.</small></div><button class="button" type="submit">Place sample booking</button></form>`;
  } else {
    content += bookingDetails(skill);
    if (role === 'mentor' && state.status === 'pending') content += '<form data-action="accept"><button class="button" type="submit">Accept session</button></form>';
    else if (role === 'mentor' && state.status === 'accepted') content += '<form data-action="complete"><button class="button" type="submit">Mark session completed</button></form>';
    else if (role === 'learner' && state.status === 'pending') content += '<p class="muted">Your request is waiting for the mentor. Switch roles to respond.</p><button class="button secondary" type="button" data-continue="mentor">Open the mentor inbox</button>';
    else if (role === 'learner' && state.status === 'accepted') content += '<p class="muted">Your session is accepted. The mentor can mark it complete after the lesson.</p><button class="button secondary" type="button" data-continue="mentor">Open the mentor view</button>';
    if (role === 'learner' && state.status === 'completed' && state.rating === null) content += '<form data-action="review"><h3>How was the session?</h3><div class="field"><label for="review-rating">Your rating</label><select id="review-rating" name="rating" required><option value="">Choose a rating</option><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Okay</option><option value="2">2 — Could improve</option><option value="1">1 — Poor</option></select></div><div class="field"><label for="review-comment">Your review (optional)</label><textarea id="review-comment" name="comment" rows="3" maxlength="1000" placeholder="What did you enjoy learning?"></textarea><small class="muted">Maximum 1,000 bytes; some characters use more than one byte.</small></div><button class="button" type="submit">Publish sample review</button></form>';
    if (state.rating !== null) content += `<div class="review-box"><strong>Published review · ${state.rating}/5</strong><p>${state.comment ? escape(state.comment) : 'A rating was shared without a written review.'}</p></div>`;
    if (role === 'admin' && state.rating !== null && !state.badge) content += '<form data-action="badge" style="margin-top:1.5rem"><button class="button" type="submit">Award First Session badge</button></form>';
    if (state.badge) content += '<div class="badge-box"><strong>✦ First Session badge</strong><br>Awarded to Demo Learner for completing and reviewing a learning session.</div>';
    if (role === 'admin' && state.rating === null) content += '<p class="muted">A badge can be awarded after the learner reviews the completed session. Follow the guide to continue.</p>';
  }
  $('#dashboard').innerHTML = content;
}
function render() {
  document.querySelectorAll('[data-role]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.role === role)));
  renderGuide(); renderDashboard(); renderSkills();
}
const messages = { book: 'Sample booking DEMO-001 created. Open the mentor view to accept it.', accept: 'Session accepted. Complete it from the mentor view when the lesson is finished.', complete: 'Session completed. The learner can now leave a review.', review: 'Sample review published. The administrator can now award a badge.', badge: 'First Session badge awarded. It is now visible in the learner view.' };
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.role) setRole(button.dataset.role);
  if (button.dataset.continue) {
    setRole(button.dataset.continue);
    const target = $('#dashboard form input, #dashboard form select, #dashboard form button') || $('#dashboard');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  if (button.dataset.skill) {
    if (state.status === null) state = transition(state, 'learner', 'select', { skillId: button.dataset.skill });
    else announce('Your current sample booking is shown below. Restart the demo to try a different skill.');
    save(); setRole('learner', false); $('#demo').scrollIntoView({ block: 'start' });
    $('#dashboard').focus({ preventScroll: true });
  }
  if (button.id === 'reset-demo') {
    state = transition(state, role, 'reset'); save(); setRole('learner', false);
    announce('Demo restarted. Choose a skill to begin a fresh exchange.');
  }
});
document.addEventListener('submit', event => {
  if (event.target.id === 'search-form') { event.preventDefault(); renderSkills(); return; }
  const action = event.target.dataset.action;
  if (!action) return;
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(event.target));
  try {
    let next = state;
    if (action === 'book') next = transition(state, role, 'select', payload);
    state = transition(next, role, action, payload);
    save(); render(); announce(messages[action]);
    $('#dashboard').focus({ preventScroll: true });
  } catch (error) { announce(error.message, true); }
});
$('#skill-search').addEventListener('input', renderSkills);
$('#skill-category').addEventListener('change', renderSkills);
window.addEventListener('popstate', () => { const value = new URLSearchParams(location.search).get('role'); role = Object.hasOwn(roles, value) ? value : 'learner'; render(); });
save(); render();
