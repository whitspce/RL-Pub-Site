(() => {
  const copyFeedback = document.querySelector('[data-copy-feedback]');
  if (navigator.clipboard?.writeText && copyFeedback) {
    document.querySelectorAll('[data-copy-text]').forEach(button => {
      button.hidden = false;
      button.addEventListener('click', async () => {
        const text = button.dataset.copyText;
        copyFeedback.textContent = '';
        try {
          await navigator.clipboard.writeText(text);
          copyFeedback.textContent = `Copied ${text}. Paste it into the Text field in Roam.`;
          button.textContent = 'Copied';
        } catch {
          copyFeedback.textContent = 'Copy was unavailable. Select the text beside the button and copy it.';
          button.textContent = 'Select text to copy';
        }
      });
    });
  }

  let selectObsMode = null;
  let selectReceiverOs = null;
  const openAnchor = () => {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return false; }
    if (!id) return false;
    const target = document.getElementById(id);
    if (!target) return false;
    let revealed = false;
    const modeHolder = target.closest('[data-mode-only]');
    if (modeHolder && selectObsMode) {
      if (modeHolder.hidden) revealed = true;
      selectObsMode(modeHolder.dataset.modeOnly, false);
    }
    const osHolder = target.closest('[data-os-only]');
    if (osHolder && selectReceiverOs) {
      if (osHolder.hidden) revealed = true;
      selectReceiverOs(osHolder.dataset.osOnly, false);
    }
    const detail = target.closest('details');
    if (detail) {
      if (!detail.open) revealed = true;
      detail.open = true;
    }
    target.querySelectorAll('details').forEach(node => {
      if (!node.open) revealed = true;
      node.open = true;
    });
    return revealed;
  };

  // Home OBS guide: lets the reader choose Same Wi-Fi network or Away from home (Tailscale),
  // and builds the two SRT addresses from the reader's details.
  // Nothing typed here is stored, sent anywhere or added to the page address.
  const builder = document.querySelector('[data-url-builder]');
  if (builder) {
    const modePicker = document.querySelector('[data-obs-mode-picker]');
    const modeButtons = modePicker ? [...modePicker.querySelectorAll('[data-obs-mode]')] : [];
    const modeStatus = document.querySelector('[data-obs-mode-status]');
    const modeOnlyNodes = [...document.querySelectorAll('[data-mode-only]')];
    const modeNoJsNodes = [...document.querySelectorAll('[data-mode-nojs]')];
    const addressLabel = builder.querySelector('[data-builder-label="address"]');
    const addressHint = builder.querySelector('[data-builder-hint="address"]');
    const phoneNote = builder.querySelector('[data-builder-phone]');
    const urlNodes = {
      obs: builder.querySelector('[data-builder-url="obs"]'),
      roam: builder.querySelector('[data-builder-url="roam"]'),
    };

    const inputs = {
      address: builder.querySelector('[data-builder-input="address"]'),
      passphrase: builder.querySelector('[data-builder-input="passphrase"]'),
    };
    const errors = {
      address: document.getElementById('builder-address-error'),
      passphrase: document.getElementById('builder-passphrase-error'),
    };
    const passphraseProblem = 'Use letters and numbers only, at least 20.';
    const placeholders = { address: 'YOUR-COMPUTER-ADDRESS', passphrase: 'YOUR-PASSPHRASE' };
    const nextSteps = {
      obs: 'Copied. Paste it into Input in OBS.',
      roam: 'Copied. Paste it into Stream URL in Roam.',
    };
    const copyButtons = [...builder.querySelectorAll('[data-builder-copy]')];
    const statuses = [...builder.querySelectorAll('[data-builder-status]')];
    const generate = builder.querySelector('[data-builder-generate]');
    const generated = builder.querySelector('[data-builder-generated]');

    let currentMode = 'tailscale';

    const wholeNumber = /^(0|[1-9]\d{0,2})$/;
    const fits = (part, [low, high]) => wholeNumber.test(part) && +part >= low && +part <= high;
    const canStart = (part, [low, high]) => {
      if (part === '') return true;
      if (!wholeNumber.test(part)) return false;
      for (let n = low; n <= high; n++) if (String(n).startsWith(part)) return true;
      return false;
    };
    const matchRanges = (value, rangeSets) => {
      const parts = value.split('.');
      if (parts.length > 4) return 'invalid';
      if (parts.length === 4 && rangeSets.some(ranges => parts.every((part, i) => fits(part, ranges[i])))) {
        return 'valid';
      }
      const last = parts.length - 1;
      const partial = rangeSets.some(ranges =>
        parts.every((part, i) => (i < last ? fits : canStart)(part, ranges[i]))
      );
      return partial ? 'partial' : 'invalid';
    };

    // Tailscale gives each device an IPv4 address from 100.64.0.0 to 100.127.255.255.
    const tailscaleRanges = [[[100, 100], [64, 127], [0, 255], [0, 255]]];
    // Standard RFC1918 home LAN IPv4 ranges: 192.168.0.0/16, 10.0.0.0/8, 172.16.0.0/12.
    const wifiRanges = [
      [[192, 192], [168, 168], [0, 255], [0, 255]],
      [[10, 10], [0, 255], [0, 255], [0, 255]],
      [[172, 172], [16, 31], [0, 255], [0, 255]],
    ];

    const addresses = {
      obs: (address, passphrase) => currentMode === 'wifi'
        ? `srt://${address}:1234?mode=listener&latency=500000`
        : `srt://${address}:1234?mode=listener&passphrase=${passphrase}&pbkeylen=32&latency=2000000`,
      roam: (address, passphrase) => currentMode === 'wifi'
        ? `srt://${address}:1234/live?latency=500`
        : `srt://${address}:1234/live?passphrase=${passphrase}&pbkeylen=256&latency=2000`,
    };

    const addressProblem = value => {
      if (currentMode === 'wifi') {
        if (matchRanges(value, tailscaleRanges) === 'valid') {
          return 'That looks like a Tailscale address. Choose Away from home above, or enter your home Wi-Fi address (usually starting with 192.168 or 10).';
        }
        return "That doesn't look like a home Wi-Fi address. It usually starts with 192.168, 10 or 172.";
      }
      if (matchRanges(value, wifiRanges) === 'valid') {
        return 'That looks like a home Wi-Fi address. Choose Same Wi-Fi network above, or enter your Tailscale address starting with 100.';
      }
      return "That doesn't look like a Tailscale address. It should start with 100.";
    };

    const checks = {
      address: value => matchRanges(value, currentMode === 'wifi' ? wifiRanges : tailscaleRanges),
      passphrase: value => {
        if (/^[A-Za-z0-9]{20,79}$/.test(value)) return 'valid';
        return /^[A-Za-z0-9]{1,19}$/.test(value) ? 'partial' : 'invalid';
      },
    };

    const read = name => {
      const value = inputs[name].value.trim();
      return { value, status: value ? checks[name](value) : 'empty' };
    };
    const showProblem = (name, show, value = '') => {
      const text = show ? (name === 'address' ? addressProblem(value) : passphraseProblem) : '';
      if (errors[name].textContent !== text) errors[name].textContent = text;
      if (show) inputs[name].setAttribute('aria-invalid', 'true');
      else inputs[name].removeAttribute('aria-invalid');
    };
    const mineSpan = text => {
      const span = document.createElement('span');
      span.className = 'url-mine';
      span.textContent = text;
      return span;
    };
    const render = () => {
      const details = { address: read('address'), passphrase: read('passphrase') };
      const addrText = details.address.status === 'valid' ? details.address.value : placeholders.address;
      const passText = details.passphrase.status === 'valid' ? details.passphrase.value : placeholders.passphrase;
      if (currentMode === 'wifi') {
        urlNodes.obs.replaceChildren(
          document.createTextNode('srt://'),
          mineSpan(addrText),
          document.createTextNode(':1234?mode=listener&latency=500000'),
        );
        urlNodes.roam.replaceChildren(
          document.createTextNode('srt://'),
          mineSpan(addrText),
          document.createTextNode(':1234/live?latency=500'),
        );
      } else {
        urlNodes.obs.replaceChildren(
          document.createTextNode('srt://'),
          mineSpan(addrText),
          document.createTextNode(':1234?mode=listener&passphrase='),
          mineSpan(passText),
          document.createTextNode('&pbkeylen=32&latency=2000000'),
        );
        urlNodes.roam.replaceChildren(
          document.createTextNode('srt://'),
          mineSpan(addrText),
          document.createTextNode(':1234/live?passphrase='),
          mineSpan(passText),
          document.createTextNode('&pbkeylen=256&latency=2000'),
        );
      }
      const ready = currentMode === 'wifi'
        ? details.address.status === 'valid'
        : details.address.status === 'valid' && details.passphrase.status === 'valid';
      copyButtons.forEach(button => { button.disabled = !ready; });
    };
    const clearStatuses = () => statuses.forEach(line => { line.textContent = ''; });
    // Errors show at once for a character that can never fit, and on leaving
    // the field when the value is still unfinished. Typing is never blocked.
    const check = (name, leaving) => {
      const { value, status } = read(name);
      showProblem(name, status === 'invalid' || (leaving && status === 'partial'), value);
      render();
    };

    selectObsMode = (mode, announce = true) => {
      currentMode = mode === 'wifi' ? 'wifi' : 'tailscale';
      modeButtons.forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.obsMode === currentMode));
      });
      modeOnlyNodes.forEach(node => {
        node.hidden = node.dataset.modeOnly !== currentMode;
      });
      if (addressLabel) {
        addressLabel.textContent = currentMode === 'wifi'
          ? "Your computer's local IP address"
          : "Your computer's Tailscale address";
      }
      if (addressHint) {
        addressHint.textContent = currentMode === 'wifi'
          ? 'Usually starts with 192.168 or 10.'
          : 'Starts with 100.';
      }
      if (phoneNote) {
        phoneNote.textContent = currentMode === 'wifi'
          ? 'Setting up the phone? Open this page on the phone too, choose Same Wi-Fi network, type the same address, and copy the Roam address there.'
          : 'Setting up the phone? Open this page on the phone too, type the same two details, and copy the Roam address there.';
      }
      if (modeStatus) {
        modeStatus.textContent = announce
          ? (currentMode === 'wifi'
            ? 'Showing steps for Same Wi-Fi network (no Tailscale needed).'
            : 'Showing steps for Away from home (uses Tailscale).')
          : '';
      }
      clearStatuses();
      const addr = read('address');
      showProblem('address', addr.status === 'invalid', addr.value);
      if (currentMode === 'wifi') {
        showProblem('passphrase', false);
      } else {
        const pass = read('passphrase');
        showProblem('passphrase', pass.status === 'invalid', pass.value);
      }
      render();
    };

    modeButtons.forEach(button => {
      button.addEventListener('click', () => selectObsMode(button.dataset.obsMode, true));
    });

    Object.keys(inputs).forEach(name => {
      inputs[name].addEventListener('input', () => { clearStatuses(); check(name, false); });
      inputs[name].addEventListener('blur', () => check(name, true));
    });

    if (window.crypto?.getRandomValues) {
      // 32 characters, so each random byte maps evenly. Leaves out 0, 1, l and o,
      // which are easy to mix up when typing the passphrase on a phone.
      const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
      generate.addEventListener('click', () => {
        const bytes = crypto.getRandomValues(new Uint8Array(24));
        inputs.passphrase.value = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
        clearStatuses();
        check('passphrase', true);
        generated.textContent = '';
        setTimeout(() => { generated.textContent = 'Passphrase filled in.'; }, 50);
      });
    } else {
      generate.hidden = true;
    }

    copyButtons.forEach(button => {
      button.addEventListener('click', async () => {
        const address = read('address');
        const passphrase = read('passphrase');
        if (address.status !== 'valid' || (currentMode === 'tailscale' && passphrase.status !== 'valid')) return;
        const which = button.dataset.builderCopy;
        const status = builder.querySelector(`[data-builder-status="${which}"]`);
        clearStatuses();
        let message = nextSteps[which];
        try {
          await navigator.clipboard.writeText(addresses[which](address.value, passphrase.value));
        } catch {
          const range = document.createRange();
          range.selectNodeContents(builder.querySelector(`[data-builder-url="${which}"]`));
          getSelection().removeAllRanges();
          getSelection().addRange(range);
          message = "Copy didn't work here. The address is selected, so copy it yourself.";
        }
        setTimeout(() => { status.textContent = message; }, 50);
      });
    });

    if (modePicker) modePicker.hidden = false;
    if (modeStatus) modeStatus.hidden = false;
    modeNoJsNodes.forEach(node => { node.hidden = true; });
    builder.querySelectorAll('[data-builder-only]').forEach(node => { node.hidden = false; });
    builder.querySelectorAll('[data-builder-nojs]').forEach(node => { node.hidden = true; });
    selectObsMode('tailscale', false);
    openAnchor();
    // Showing the form moves the page. Put a linked section back in view.
    let target;
    try { target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { target = null; }
    if (target) target.scrollIntoView();
  } else {
    const osPicker = document.querySelector('[data-os-picker]');
    if (osPicker) {
      const osButtons = [...osPicker.querySelectorAll('[data-os-choice]')];
      const osOnlyNodes = [...document.querySelectorAll('[data-os-only]')];
      const osNoJsNodes = [...document.querySelectorAll('[data-os-nojs]')];
      const osStatus = document.querySelector('[data-os-status]');
      const osMobileNote = document.querySelector('[data-os-mobile-note]');
      const osLabels = {
        windows: 'Showing Windows download and setup steps.',
        macos: 'Showing macOS download and setup steps.',
        linux: 'Showing Linux download and setup steps.',
      };
      const detectOs = () => {
        const ua = navigator.userAgent || '';
        const plat = (navigator.userAgentData?.platform || navigator.platform || '').toString();
        const isIpadDesktop = (navigator.maxTouchPoints || 0) > 1 && /Mac/i.test(plat || ua);
        const isMobile = Boolean(navigator.userAgentData?.mobile) ||
          /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
          isIpadDesktop;
        if (isMobile) return { os: 'windows', mobile: true };
        if (/Win/i.test(plat) || /Windows/i.test(ua)) return { os: 'windows', mobile: false };
        if (/Mac/i.test(plat) || /Macintosh|Mac OS X/i.test(ua)) return { os: 'macos', mobile: false };
        if ((/Linux/i.test(plat) || /Linux/i.test(ua)) && !/Android|CrOS/i.test(ua)) {
          return { os: 'linux', mobile: false };
        }
        return { os: 'windows', mobile: false };
      };
      selectReceiverOs = (os, announce = true) => {
        const active = Object.prototype.hasOwnProperty.call(osLabels, os) ? os : 'windows';
        osButtons.forEach(btn => {
          btn.setAttribute('aria-pressed', String(btn.dataset.osChoice === active));
        });
        osOnlyNodes.forEach(node => {
          node.hidden = node.dataset.osOnly !== active;
        });
        if (osStatus) {
          osStatus.textContent = announce ? osLabels[active] : '';
        }
      };
      osButtons.forEach(btn => {
        btn.addEventListener('click', () => selectReceiverOs(btn.dataset.osChoice, true));
      });
      const detected = detectOs();
      osPicker.hidden = false;
      if (osStatus) osStatus.hidden = false;
      if (osMobileNote) osMobileNote.hidden = !detected.mobile;
      osNoJsNodes.forEach(node => { node.hidden = true; });
      selectReceiverOs(detected.os, false);
      openAnchor();
      let target;
      try { target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { target = null; }
      if (target) target.scrollIntoView();
    } else {
      openAnchor();
    }
  }
  window.addEventListener('hashchange', () => {
    if (openAnchor()) {
      let target;
      try { target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { target = null; }
      if (target) target.scrollIntoView();
    }
  });

  const input = document.querySelector('[data-faq-search]');
  if (!input) return;
  input.closest('.faq-search').hidden = false;
  const items = [...document.querySelectorAll('.faq-item')];
  const groups = [...document.querySelectorAll('.faq-group')];
  const count = document.querySelector('[data-faq-count]');
  const empty = document.querySelector('[data-faq-empty]');
  const initialOpen = new Set(items.filter(item => item.open));
  input.addEventListener('input', () => {
    const words = input.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    let visible = 0;
    items.forEach(item => {
      const matches = words.every(word => item.textContent.toLocaleLowerCase().includes(word));
      item.hidden = !matches;
      if (matches) visible++;
      item.open = words.length > 0 ? matches : initialOpen.has(item);
    });
    groups.forEach(group => { group.hidden = !group.querySelector('.faq-item:not([hidden])'); });
    count.textContent = words.length ? `${visible} ${visible === 1 ? 'answer' : 'answers'} found` : `${items.length} practical answers`;
    empty.hidden = visible > 0;
  });
  window.addEventListener('hashchange', () => {
    if (input.value) {
      input.value = '';
      input.dispatchEvent(new Event('input'));
      openAnchor();
    }
  });
})();
