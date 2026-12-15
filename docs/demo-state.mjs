export const skills = Object.freeze([
  { id: 1, title: 'Introduction to Web Development', category: 'Technology', level: 'Beginner', mentor: 'Demo Mentor', initials: 'AM', description: 'Build your first page with HTML, CSS, and JavaScript.' },
  { id: 2, title: 'Graphic Design Essentials', category: 'Creative', level: 'Beginner', mentor: 'Demo Designer', initials: 'SK', description: 'Make color, typography, and layout work together.' },
  { id: 3, title: 'Conversational English', category: 'Languages', level: 'Intermediate', mentor: 'Demo Language Partner', initials: 'RN', description: 'Find your confidence in everyday conversations.' },
  { id: 4, title: 'Python for Problem Solving', category: 'Technology', level: 'Beginner', mentor: 'Demo Developer', initials: 'TH', description: 'Turn a tricky problem into a few clear lines of code.' },
  { id: 5, title: 'Acoustic Guitar Basics', category: 'Creative', level: 'Beginner', mentor: 'Demo Musician', initials: 'FA', description: 'Learn a few chords and play your first song.' },
  { id: 6, title: 'Make Sense of Calculus', category: 'Academic', level: 'Intermediate', mentor: 'Demo Study Partner', initials: 'MJ', description: 'Get comfortable with limits, derivatives, and integrals.' }
]);
export const roles = Object.freeze({ learner: 'Learner', mentor: 'Mentor', admin: 'Administrator' });
export const steps = Object.freeze([
  { role: 'learner', title: 'Request a session', help: 'Choose a future time and send a sample booking.' },
  { role: 'mentor', title: 'Accept the request', help: 'Open the mentor inbox and accept the same booking.' },
  { role: 'mentor', title: 'Complete the session', help: 'Mark the accepted session as completed.' },
  { role: 'learner', title: 'Leave a review', help: 'Switch to the learner and share your experience.' },
  { role: 'admin', title: 'Award a badge', help: 'Inspect the booking and review, then recognize the learner.' }
]);
export function initialState() { return { skillId: 1, status: null, slot: '', rating: null, comment: '', badge: false }; }
export function getStep(state) {
  if (state.status === null) return 0;
  if (state.status === 'pending') return 1;
  if (state.status === 'accepted') return 2;
  return state.rating === null ? 3 : state.badge ? 5 : 4;
}
export function slotTimestamp(slot) {
  if (typeof slot !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot)) return NaN;
  const timestamp = Date.parse(`${slot}:00+06:00`);
  if (!Number.isFinite(timestamp)) return NaN;
  return new Date(timestamp + 6 * 3600000).toISOString().slice(0, 16) === slot ? timestamp : NaN;
}
export function restoreState(value) {
  const fresh = initialState();
  if (!value || typeof value !== 'object' || !skills.some(skill => skill.id === value.skillId)) return fresh;
  if (![null, 'pending', 'accepted', 'completed'].includes(value.status)) return fresh;
  if (value.status !== null && !Number.isFinite(slotTimestamp(value.slot))) return fresh;
  if (value.rating !== null && (!Number.isInteger(value.rating) || value.rating < 1 || value.rating > 5 || value.status !== 'completed')) return fresh;
  if (typeof value.comment !== 'string' || new TextEncoder().encode(value.comment).length > 1000 || typeof value.badge !== 'boolean') return fresh;
  if (value.badge && value.rating === null) return fresh;
  return value.status === null ? { ...fresh, skillId: value.skillId } : { skillId: value.skillId, status: value.status, slot: value.slot, rating: value.rating, comment: value.comment, badge: value.badge };
}
export function transition(state, role, action, payload = {}, now = Date.now()) {
  if (action === 'reset') return initialState();
  if (action === 'select' && state.status === null && skills.some(skill => skill.id === Number(payload.skillId))) return { ...state, skillId: Number(payload.skillId) };
  if (action === 'book' && role === 'learner' && state.status === null) {
    if (!(slotTimestamp(payload.slot) > now)) throw new Error('Choose a valid future session time in Bangladesh time (Asia/Dhaka).');
    return { ...state, slot: payload.slot, status: 'pending' };
  }
  if (action === 'accept' && role === 'mentor' && state.status === 'pending') return { ...state, status: 'accepted' };
  if (action === 'complete' && role === 'mentor' && state.status === 'accepted') return { ...state, status: 'completed' };
  if (action === 'review' && role === 'learner' && state.status === 'completed' && state.rating === null) {
    const rating = Number(payload.rating);
    const comment = String(payload.comment ?? '').trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || new TextEncoder().encode(comment).length > 1000) throw new Error('Choose a rating from 1 to 5 and keep your review under 1,000 bytes.');
    return { ...state, rating, comment };
  }
  if (action === 'badge' && role === 'admin' && state.rating !== null && !state.badge) return { ...state, badge: true };
  throw new Error('That action is not available yet. Follow the next step in the guide.');
}
export function filterSkills(query = '', category = '') {
  const term = query.trim().toLowerCase();
  return skills.filter(skill => (!category || skill.category === category) && `${skill.title} ${skill.description} ${skill.category} ${skill.level} ${skill.mentor}`.toLowerCase().includes(term));
}
