import { initStandaloneI18n } from './standaloneI18n.js';
import { runPublisherChecks } from './publisherChecks.js';
import { hidePublishLinkWhenUnavailable } from './publishAvailability.js';

async function start() {
  const $ = id => document.getElementById(id);
  const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
  try {
    await initStandaloneI18n();
    window.qrtPublisherChecks = runPublisherChecks;
    hidePublishLinkWhenUnavailable().catch(error => console.warn('Publish link check failed', error));
    await import('./main.js');
  } catch (error) {
    console.error(error);
    if ($('bootStatus')) $('bootStatus').textContent = t('app.error');
    if ($('toast')) {
      $('toast').textContent = t('app.error');
      $('toast').hidden = false;
    }
  }
}

start();
