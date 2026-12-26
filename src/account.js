// Signing up, signing in, signing out and deleting an account.
import { $ } from './lib/text.js';
import { clearLocal, state } from './state.js';
import { connect, disconnect, flush, pullNow, supabase } from './cloud.js';
import { drawCalendarReview } from './import-calendar.js';
import { drawSyllabusReview } from './import-syllabus.js';
import { clearPlan } from './plan.js';
import { draw } from './views.js';

const FORMS = {
  signIn: { title: 'Sign in', button: 'Sign in' },
  signUp: { title: 'Create an account', button: 'Create account' },
  reset: { title: 'Reset your password', button: 'Email me a link' },
  newPassword: { title: 'Choose a new password', button: 'Save password' },
};

const ERRORS = {
  invalid_credentials: "That email and password don't match.",
  user_already_exists: 'That email already has an account. Sign in instead.',
  email_exists: 'That email already has an account. Sign in instead.',
  weak_password: 'Pick a stronger password, at least 8 characters.',
  email_not_confirmed: 'Open the link in your confirmation email first.',
  email_address_invalid: 'Check that email address.',
  otp_expired: 'That link has expired or was already used. Get a new one below.',
  same_password: "That's already your password. Pick a new one.",
};
function describeError(error) {
  if (error.code?.includes('rate_limit')) {
    return 'Too many tries. Wait a few minutes and try again.';
  }
  return ERRORS[error.code] || 'Something went wrong. Check your connection and try again.';
}

let user = null;
let form = 'signIn';
let resetToken = ''; // From the link in a reset email, until it's used.

function showForm(name) {
  form = name;
  const hasEmail = name !== 'newPassword';
  const hasPassword = name !== 'reset';
  $('atitle').textContent = FORMS[name].title;
  $('ago').textContent = FORMS[name].button;
  $('ainfo').hidden = !hasEmail || !hasPassword;
  $('alem').hidden = $('aemail').disabled = !hasEmail;
  $('alpw').hidden = $('apass').disabled = !hasPassword;
  $('apass').autocomplete = name === 'signIn' ? 'current-password' : 'new-password';
  $('aswap').hidden = !hasEmail;
  $('aswap').textContent = name === 'signIn' ? 'Create an account' : 'I have an account';
  $('aforgot').hidden = name !== 'signIn';
  $('amsg').textContent = '';
}

function openDialog() {
  const signedIn = Boolean(user) && form !== 'newPassword';
  $('aform').hidden = signedIn;
  $('ain').hidden = !signedIn;
  if (signedIn) {
    $('awho').textContent = `Signed in as ${user.email}`;
    $('aout').textContent = '';
    delete $('asignout').dataset.sure;
    delete $('adel').dataset.sure;
    $('asignout').textContent = 'Sign out';
    $('adel').textContent = 'Delete my account and data';
  }
  if (!$('adlg').open) $('adlg').showModal();
}

/** The first press asks, the second one goes ahead. Returns true on the second. */
function confirmed(button, label, warning) {
  if (button.dataset.sure) return true;
  button.dataset.sure = '1';
  button.textContent = label;
  $('aout').textContent = warning;
  return false;
}

function forgetUser() {
  user = null;
  disconnect();
  clearLocal();
  clearPlan();
  $('acct').textContent = 'Sign in';
  $('syltext').value = '';
  $('toast').hidden = true;
  drawSyllabusReview();
  drawCalendarReview();
  draw();
}

async function finishSignOut() {
  await supabase.auth.signOut({ scope: 'local' });
  if (user) forgetUser();
  $('adlg').close();
}

/** The link in a reset email ends in #reset= and a one-time token. */
function openResetLink() {
  const token = location.hash.match(/^#reset=([\w-]+)$/)?.[1];
  if (!token) return;
  resetToken = token;
  history.replaceState(null, '', location.pathname); // Keep it out of the browser's history.
  showForm('newPassword');
  openDialog();
}

/**
 * The token works once, so it's only used when someone saves a new password. Some school email
 * systems open every link to check it, which would use it up if opening the page were enough.
 */
async function saveNewPassword(password) {
  if (resetToken) {
    const result = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: resetToken });
    if (result.error) return result;
    resetToken = '';
  }
  return supabase.auth.updateUser({ password });
}

function submit() {
  const email = $('aemail').value.trim();
  const password = $('apass').value;
  if (form === 'signIn') return supabase.auth.signInWithPassword({ email, password });
  if (form === 'signUp') return supabase.auth.signUp({ email, password });
  if (form === 'newPassword') return saveNewPassword(password);
  return supabase.auth.resetPasswordForEmail(email);
}

function onAuthChange(session) {
  if (!session) {
    if (user) forgetUser();
    return;
  }
  const isNew = session.user.id !== user?.id;
  user = session.user;
  $('acct').textContent = 'Account';
  if (isNew) connect(user);
}

/** The page opened with no connection, so check who's signed in now that there is one. */
async function finishOfflineStart() {
  const { data } = await supabase.auth.getSession();
  if (!data.session && !user) disconnect(); // The sign-in ran out in the meantime.
}

export function startAccounts() {
  $('acct').onclick = () => {
    if (!user) showForm('signIn');
    openDialog();
  };
  $('aclose').onclick = $('aclose2').onclick = () => $('adlg').close();
  $('aswap').onclick = () => showForm(form === 'signIn' ? 'signUp' : 'signIn');
  $('aforgot').onclick = () => showForm('reset');

  openResetLink();
  addEventListener('hashchange', openResetLink);

  $('aform').onsubmit = async (e) => {
    e.preventDefault();
    $('ago').disabled = true;
    $('amsg').textContent = 'One moment.';
    const { data, error } = await submit().catch((problem) => ({ error: problem }));
    $('ago').disabled = false;
    if (error) {
      if (error.code === 'otp_expired') showForm('reset');
      $('amsg').textContent = describeError(error);
      return;
    }
    $('apass').value = '';
    if (form === 'reset') {
      // Said either way, so this can't be used to find out who has an account.
      $('amsg').textContent = 'If that email has an account, a link is on its way.';
    } else if (form === 'signUp' && !data.session) {
      $('amsg').textContent = 'Check your email for a link to finish.';
    } else {
      form = 'signIn';
      $('adlg').close();
    }
  };

  $('asignout').onclick = async (e) => {
    const button = e.currentTarget;
    if (!button.dataset.sure && (await flush())) {
      confirmed(
        button,
        'Sign out anyway',
        "Some changes haven't synced yet. Signing out now loses them.",
      );
      return;
    }
    await finishSignOut();
  };

  $('adel').onclick = async (e) => {
    const warning = "This erases your planner on every device. It can't be undone.";
    if (!confirmed(e.currentTarget, 'Yes, delete it all for good', warning)) return;
    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      $('aout').textContent = "That didn't work. Try again.";
      return;
    }
    await finishSignOut();
  };

  // With no connection there's no way to check who's signed in, so don't ask them to sign in again.
  disconnect(!navigator.onLine && state.owner ? 'offline' : 'signedOut');
  // Supabase says not to call it from inside this callback, so let it finish first.
  supabase.auth.onAuthStateChange((_event, session) => setTimeout(() => onAuthChange(session), 0));
  document.addEventListener('visibilitychange', () => document.hidden || pullNow());
  addEventListener('online', () => {
    if (user) pullNow();
    else finishOfflineStart();
  });
  setInterval(() => document.hidden || pullNow(), 30_000);
}
