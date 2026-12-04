import { getLocale, onLocaleChange, setLocale, t } from './index';
import { isLocale, LOCALE_NAMES, LOCALES, type Locale } from './locales';

const FLAG_SVGS: Record<Locale, string> = {
  en: `
    <svg viewBox="0 0 60 40" aria-hidden="true" focusable="false">
      <rect width="60" height="40" fill="#012169"/>
      <path d="M0 0l60 40M60 0L0 40" stroke="#ffffff" stroke-width="8"/>
      <path d="M0 0l60 40M60 0L0 40" stroke="#c8102e" stroke-width="4"/>
      <path d="M30 0v40M0 20h60" stroke="#ffffff" stroke-width="14"/>
      <path d="M30 0v40M0 20h60" stroke="#c8102e" stroke-width="8"/>
    </svg>`,
  pl: `
    <svg viewBox="0 0 60 40" aria-hidden="true" focusable="false">
      <rect width="60" height="20" fill="#ffffff"/>
      <rect y="20" width="60" height="20" fill="#dc143c"/>
    </svg>`,
  es: `
    <svg viewBox="0 0 60 40" aria-hidden="true" focusable="false">
      <rect width="60" height="40" fill="#aa151b"/>
      <rect y="10" width="60" height="20" fill="#f1bf00"/>
    </svg>`,
  fr: `
    <svg viewBox="0 0 60 40" aria-hidden="true" focusable="false">
      <rect width="20" height="40" fill="#0055a4"/>
      <rect x="20" width="20" height="40" fill="#ffffff"/>
      <rect x="40" width="20" height="40" fill="#ef4135"/>
    </svg>`,
  it: `
    <svg viewBox="0 0 60 40" aria-hidden="true" focusable="false">
      <rect width="20" height="40" fill="#009246"/>
      <rect x="20" width="20" height="40" fill="#ffffff"/>
      <rect x="40" width="20" height="40" fill="#ce2b37"/>
    </svg>`,
};

export interface LanguageSwitcherHandle {
  destroy(): void;
}

/**
 * A single subtle flag fixed in the top-right corner. It is mounted once,
 * outside the re-rendered game root, so it survives screen changes and can only
 * open a tiny flag popover that overlays content.
 */
export function mountLanguageSwitcher(): LanguageSwitcherHandle {
  const host = document.createElement('div');
  host.className = 'lang-switch';
  host.dataset.languageSwitcher = 'true';
  host.dataset.open = 'false';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'lang-switch__trigger';
  trigger.dataset.langTrigger = 'true';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');

  const menu = document.createElement('div');
  menu.className = 'lang-switch__menu';
  menu.dataset.langMenu = 'true';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;

  host.append(trigger, menu);

  let open = false;

  const updateLabels = (): void => {
    const locale = getLocale();

    trigger.innerHTML = FLAG_SVGS[locale];
    trigger.setAttribute(
      'aria-label',
      t('language.trigger', { language: LOCALE_NAMES[locale] }),
    );
    menu.setAttribute('aria-label', t('language.menu'));

    const options = LOCALES.filter((item) => item !== locale).map((item) => {
      const option = document.createElement('button');

      option.type = 'button';
      option.className = 'lang-switch__option';
      option.dataset.locale = item;
      option.setAttribute('role', 'menuitem');
      option.setAttribute('aria-label', LOCALE_NAMES[item]);
      option.setAttribute('lang', item);
      option.innerHTML = FLAG_SVGS[item];

      return option;
    });

    menu.replaceChildren(...options);
  };

  const openMenu = (focusFirst: boolean): void => {
    if (open) {
      return;
    }

    open = true;
    host.dataset.open = 'true';
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');

    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>('.lang-switch__option')?.focus();
    }
  };

  const closeMenu = (returnFocus: boolean): void => {
    if (!open) {
      return;
    }

    open = false;
    host.dataset.open = 'false';
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');

    if (returnFocus) {
      trigger.focus();
    }
  };

  const handleTriggerClick = (event: MouseEvent): void => {
    event.preventDefault();

    if (open) {
      closeMenu(true);
    } else {
      openMenu(true);
    }
  };

  const handleTriggerKeyDown = (event: KeyboardEvent): void => {
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowLeft'
    ) {
      event.preventDefault();
      openMenu(true);
    }
  };

  const handleMenuClick = (event: MouseEvent): void => {
    const target = event.target;

    if (!(target instanceof Element)) {
      return;
    }

    const option = target.closest<HTMLButtonElement>('[data-locale]');
    const locale = option?.dataset.locale;

    if (option === null || option === undefined || !isLocale(locale)) {
      return;
    }

    closeMenu(true);
    setLocale(locale);
  };

  const handleMenuKeyDown = (event: KeyboardEvent): void => {
    const options = [
      ...menu.querySelectorAll<HTMLButtonElement>('.lang-switch__option'),
    ];

    if (options.length === 0) {
      return;
    }

    const activeIndex = options.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    let nextIndex: number | null = null;

    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (activeIndex + 1) % options.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (activeIndex - 1 + options.length) % options.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = options.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      options[nextIndex]?.focus();
    }
  };

  const handleDocumentClick = (event: MouseEvent): void => {
    if (!open) {
      return;
    }

    const target = event.target;

    if (!(target instanceof Node) || !host.contains(target)) {
      closeMenu(false);
    }
  };

  /**
   * The capture listener keeps answer shortcuts (1-4) from reaching the game
   * while the switcher has focus or its popover is open.
   */
  const handleDocumentKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    const inside = target instanceof Node && host.contains(target);
    const answerKey = /^[1-4]$/.test(event.key);

    if ((open || inside) && answerKey) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    }
  };

  const handleFocusOut = (event: FocusEvent): void => {
    if (!open) {
      return;
    }

    const next = event.relatedTarget;

    if (next instanceof Node && host.contains(next)) {
      return;
    }

    closeMenu(false);
  };

  trigger.addEventListener('click', handleTriggerClick);
  trigger.addEventListener('keydown', handleTriggerKeyDown);
  menu.addEventListener('click', handleMenuClick);
  menu.addEventListener('keydown', handleMenuKeyDown);
  host.addEventListener('focusout', handleFocusOut);
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleDocumentKeyDown, true);

  const unsubscribe = onLocaleChange(updateLabels);

  updateLabels();
  (document.body ?? document.documentElement).append(host);

  return {
    destroy: () => {
      unsubscribe();
      trigger.removeEventListener('click', handleTriggerClick);
      trigger.removeEventListener('keydown', handleTriggerKeyDown);
      menu.removeEventListener('click', handleMenuClick);
      menu.removeEventListener('keydown', handleMenuKeyDown);
      host.removeEventListener('focusout', handleFocusOut);
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleDocumentKeyDown, true);
      host.remove();
    },
  };
}
