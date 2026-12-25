/*!
 * PeakHealth Pharmacy - cookie consent, consent-gated Google Analytics and limited Meta Pixel.
 * Approved scope (Kez, 23 Dec 2026): cookie banner first; GA4 only after analytics consent;
 * Meta Pixel only after marketing consent, PageView + Schedule (DigiPharma booking link click,
 * once per visit). No Contact, Lead, custom events, custom parameters, advanced matching,
 * Conversions API or noscript pixel. Meta automatic events are switched off.
 * The real pixel and GA4 only load on peakhealthpharmacy.co.uk. On preview hosts
 * (Netlify deploy previews, localhost) nothing is sent to Meta or Google; events are logged
 * to the browser console with the prefix "[PeakHealth consent preview]".
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'ph_cookie_consent';
    var BANNER_VERSION = 1;
    var REASK_AFTER_MS = 365 * 24 * 60 * 60 * 1000; // ask again after 12 months
    var GA_ID = 'G-5SEEYNL40B';
    var PIXEL_ID = '1295828542759867';
    var BOOKING_HOST = 'widget.digipharma.co.uk';
    var BOOKING_PATH = '/book/peakhealth-pharmacy';
    var SCHEDULE_KEY = 'ph_pixel_schedule_sent';
    var PROD_HOSTS = ['peakhealthpharmacy.co.uk', 'www.peakhealthpharmacy.co.uk'];

    var isProduction = PROD_HOSTS.indexOf(location.hostname.toLowerCase()) !== -1;

    var state = { analytics: false, marketing: false, decided: false };
    var gaLoaded = false;
    var pixelLoaded = false;
    var lastFocused = null;

    function log() {
        if (isProduction || !window.console) return;
        var args = ['[PeakHealth consent preview]'].concat(Array.prototype.slice.call(arguments));
        console.log.apply(console, args);
    }

    /* ---------- stored choice ---------- */

    function readChoice() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return null;
            var c = JSON.parse(raw);
            if (!c || c.version !== BANNER_VERSION || typeof c.analytics !== 'boolean' || typeof c.marketing !== 'boolean') return null;
            var t = Date.parse(c.date);
            if (isNaN(t) || Date.now() - t > REASK_AFTER_MS) return null;
            return c;
        } catch (e) {
            return null;
        }
    }

    function saveChoice(analytics, marketing) {
        var c = { analytics: !!analytics, marketing: !!marketing, date: new Date().toISOString(), version: BANNER_VERSION };
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(c)); } catch (e) { /* storage blocked: choice lasts for this page only */ }
        return c;
    }

    /* ---------- cookies ---------- */

    function cookieDomains() {
        var h = location.hostname;
        var list = ['', h, '.' + h];
        var parts = h.split('.');
        if (parts.length > 2) {
            var base = parts.slice(-2).join('.');
            list.push(base, '.' + base);
        }
        return list;
    }

    function deleteCookies(match) {
        var names = document.cookie.split(';').map(function (p) { return p.split('=')[0].trim(); }).filter(match);
        var domains = cookieDomains();
        names.forEach(function (name) {
            domains.forEach(function (d) {
                document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + (d ? '; domain=' + d : '');
            });
        });
        if (names.length) log('Cleared cookies:', names.join(', '));
        return names;
    }

    var isGaCookie = function (n) { return n.indexOf('_ga') === 0 || n === '_gid' || n.indexOf('_gat') === 0; };
    var isMetaCookie = function (n) { return n === '_fbp' || n === '_fbc'; };

    /* ---------- Google Analytics ---------- */

    function loadGA() {
        if (gaLoaded || !state.analytics) return;
        gaLoaded = true;
        window['ga-disable-' + GA_ID] = false;
        if (!isProduction) {
            log('Analytics consent given: Google Analytics (' + GA_ID + ') WOULD load here on the live site. Not loaded on this preview host.');
            return;
        }
        window.dataLayer = window.dataLayer || [];
        window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
        window.gtag('js', new Date());
        window.gtag('config', GA_ID);
        var s = document.createElement('script');
        s.async = true;
        s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
        document.head.appendChild(s);
    }

    function gaBookClick() {
        if (!state.analytics) return;
        if (!isProduction) { log('GA4 event "book_click" WOULD be sent on the live site.'); return; }
        if (typeof window.gtag === 'function') window.gtag('event', 'book_click');
    }

    /* ---------- Meta Pixel ---------- */

    function loadPixel() {
        if (pixelLoaded || !state.marketing) return;
        pixelLoaded = true;
        if (!isProduction) {
            log('Marketing consent given: Meta Pixel (' + PIXEL_ID + ') WOULD load here on the live site. Not loaded on this preview host.');
            log('Meta Pixel event "PageView" WOULD be sent.');
            return;
        }
        /* Standard Meta Pixel base code */
        !function (f, b, e, v, n, t, s) {
            if (f.fbq) return; n = f.fbq = function () {
                n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
            };
            if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
            t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0];
            s.parentNode.insertBefore(t, s);
        }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
        window.fbq('set', 'autoConfig', false, PIXEL_ID); // no automatic events (button clicks, scroll depth, etc.)
        window.fbq('init', PIXEL_ID);                     // no advanced matching data passed
        window.fbq('track', 'PageView');
    }

    function scheduleSentThisVisit() {
        try { return sessionStorage.getItem(SCHEDULE_KEY) === '1'; } catch (e) { return false; }
    }

    function markScheduleSent() {
        try { sessionStorage.setItem(SCHEDULE_KEY, '1'); } catch (e) { /* ignore */ }
    }

    function pixelSchedule() {
        if (!state.marketing || scheduleSentThisVisit()) return false;
        markScheduleSent();
        if (!isProduction) { log('Meta Pixel event "Schedule" WOULD be sent (booking button click, once per visit).'); return false; }
        if (typeof window.fbq === 'function') window.fbq('track', 'Schedule');
        return true;
    }

    function isBookingUrl(href) {
        if (!href) return false;
        try {
            var u = new URL(href, location.href);
            return u.hostname === BOOKING_HOST && u.pathname.replace(/\/$/, '') === BOOKING_PATH;
        } catch (e) { return false; }
    }

    function bookingLinkFrom(target) {
        if (!target || !target.closest) return null;
        var a = target.closest('a[href]');
        if (a && isBookingUrl(a.getAttribute('href'))) return a;
        // Clickable panels navigate to their single link when the panel itself is clicked
        var panel = target.closest('.panel-clickable');
        if (panel && !target.closest('a, button')) {
            var links = Array.prototype.filter.call(panel.querySelectorAll('a[href]'), function (l) { return isBookingUrl(l.getAttribute('href')); });
            if (links.length) return links[0];
        }
        return null;
    }

    function onBookingInteraction(e) {
        if (e.type === 'auxclick' && e.button !== 1) return;
        var link = bookingLinkFrom(e.target);
        if (!link) return;
        gaBookClick();
        var sent = pixelSchedule();
        // Give the pixel beacon a moment to leave before the page navigates away (same tab only).
        var sameTab = e.type === 'click' && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && link.target !== '_blank';
        if (sent && sameTab && e.target.closest('a[href]')) {
            e.preventDefault();
            var href = link.href;
            setTimeout(function () { window.location.href = href; }, 300);
        }
    }

    document.addEventListener('click', onBookingInteraction, true);
    document.addEventListener('auxclick', onBookingInteraction, true);
    // Site search "Book a Consultation" result navigates on mousedown
    document.addEventListener('mousedown', function (e) {
        var a = e.target && e.target.closest && e.target.closest('a[href]');
        if (a && isBookingUrl(a.getAttribute('href')) && a.closest('[class*="search"]')) {
            gaBookClick();
            pixelSchedule();
        }
    }, true);

    /* ---------- applying a choice ---------- */

    function applyChoice(choice, previous) {
        var hadAnalytics = previous ? previous.analytics : state.analytics;
        var hadMarketing = previous ? previous.marketing : state.marketing;
        state.analytics = !!(choice && choice.analytics);
        state.marketing = !!(choice && choice.marketing);
        state.decided = !!choice;

        var withdrew = false;
        if (hadAnalytics && !state.analytics) {
            window['ga-disable-' + GA_ID] = true;
            deleteCookies(isGaCookie);
            withdrew = true;
        }
        if (hadMarketing && !state.marketing) {
            deleteCookies(isMetaCookie);
            try { sessionStorage.removeItem(SCHEDULE_KEY); } catch (e) { /* ignore */ }
            withdrew = true;
        }
        if (withdrew) {
            log('Consent withdrawn: tracking stopped. Reloading so nothing keeps running.');
            // Reload so any already-loaded tracking code stops running.
            setTimeout(function () { location.reload(); }, 50);
            return;
        }
        if (state.analytics) loadGA();
        if (state.marketing) loadPixel();
        if (!state.analytics && !state.marketing) log('No optional consent: Google Analytics and Meta Pixel are not loaded.');
    }

    /* ---------- banner UI ---------- */

    var banner, panel, mainView, analyticsSwitch, marketingSwitch;

    function el(tag, attrs, html) {
        var n = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
        if (html != null) n.innerHTML = html;
        return n;
    }

    function buildBanner() {
        banner = el('div', { 'class': 'ph-consent', 'id': 'ph-consent', 'role': 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'ph-consent-title', 'aria-describedby': 'ph-consent-text', 'hidden': '' });
        banner.innerHTML =
            '<div class="ph-consent__inner">' +
              '<div class="ph-consent__main">' +
                '<h2 class="ph-consent__title" id="ph-consent-title">Your cookie choices</h2>' +
                '<p class="ph-consent__text" id="ph-consent-text">We\u2019d like to use optional cookies to see how our website is used (Google Analytics) and to measure whether our Facebook and Instagram posts bring people here (Meta Pixel). If you accept, they receive information about your visit, such as the pages you view and the booking buttons you click. As we are a pharmacy, those pages may relate to your health, so only accept if you are comfortable with that. Rejecting is fine and doesn\u2019t affect how the site works. You can change your mind any time using \u201cCookie settings\u201d at the bottom of every page. <a href="/privacy">Privacy Policy</a></p>' +
                '<div class="ph-consent__buttons">' +
                  '<button type="button" class="ph-consent__btn" data-consent="accept">Accept all</button>' +
                  '<button type="button" class="ph-consent__btn" data-consent="reject">Reject all</button>' +
                  '<button type="button" class="ph-consent__btn" data-consent="choose" aria-expanded="false" aria-controls="ph-consent-panel">Choose</button>' +
                '</div>' +
              '</div>' +
              '<div class="ph-consent__panel" id="ph-consent-panel" hidden>' +
                '<h2 class="ph-consent__title">Your cookie choices</h2>' +
                '<div class="ph-consent__option">' +
                  '<div class="ph-consent__option-text"><strong>Essential (always on):</strong> Remembers your cookie choice on this device. It doesn\u2019t track you.</div>' +
                  '<span class="ph-consent__always">Always on</span>' +
                '</div>' +
                '<div class="ph-consent__option">' +
                  '<label class="ph-consent__option-text" for="ph-consent-analytics"><strong>Analytics (Google Analytics):</strong> Shows us which pages are visited and which buttons are used, so we can improve the site. Processed by Google.</label>' +
                  '<label class="ph-consent__switch"><input type="checkbox" id="ph-consent-analytics" role="switch"><span class="ph-consent__slider" aria-hidden="true"></span><span class="ph-consent__sr">Analytics (Google Analytics)</span></label>' +
                '</div>' +
                '<div class="ph-consent__option">' +
                  '<label class="ph-consent__option-text" for="ph-consent-marketing"><strong>Marketing (Meta Pixel):</strong> Tells Meta (Facebook and Instagram) that you visited our site or clicked a booking button, so we can see whether our posts bring visitors. Meta may be able to link this to your Facebook or Instagram account.</label>' +
                  '<label class="ph-consent__switch"><input type="checkbox" id="ph-consent-marketing" role="switch"><span class="ph-consent__slider" aria-hidden="true"></span><span class="ph-consent__sr">Marketing (Meta Pixel)</span></label>' +
                '</div>' +
                '<div class="ph-consent__buttons ph-consent__buttons--two">' +
                  '<button type="button" class="ph-consent__btn" data-consent="save">Save my choices</button>' +
                  '<button type="button" class="ph-consent__btn" data-consent="reject">Reject all</button>' +
                '</div>' +
              '</div>' +
            '</div>';
        document.body.appendChild(banner);
        mainView = banner.querySelector('.ph-consent__main');
        panel = banner.querySelector('.ph-consent__panel');
        analyticsSwitch = banner.querySelector('#ph-consent-analytics');
        marketingSwitch = banner.querySelector('#ph-consent-marketing');

        banner.addEventListener('click', function (e) {
            var b = e.target.closest('[data-consent]');
            if (!b) return;
            var action = b.getAttribute('data-consent');
            if (action === 'accept') decide(true, true);
            else if (action === 'reject') decide(false, false);
            else if (action === 'save') decide(analyticsSwitch.checked, marketingSwitch.checked);
            else if (action === 'choose') showPanel(true);
        });
    }

    function updateOffset() {
        var h = banner && !banner.hidden ? banner.offsetHeight : 0;
        document.documentElement.style.setProperty('--ph-consent-height', h + 'px');
    }

    function showBanner(openPanel) {
        if (!banner) buildBanner();
        lastFocused = document.activeElement;
        // Switches start off, unless reopening settings with an existing choice
        var stored = readChoice();
        analyticsSwitch.checked = !!(stored && stored.analytics);
        marketingSwitch.checked = !!(stored && stored.marketing);
        if (!stored) { analyticsSwitch.checked = false; marketingSwitch.checked = false; }
        banner.hidden = false;
        document.body.classList.add('ph-consent-open');
        showPanel(!!openPanel);
        updateOffset();
        var focusTarget = openPanel ? panel.querySelector('[data-consent="save"]') : banner.querySelector('[data-consent="accept"]');
        try { focusTarget.focus({ preventScroll: true }); } catch (e) { focusTarget.focus(); }
    }

    function showPanel(show) {
        mainView.hidden = show;
        panel.hidden = !show;
        var choose = banner.querySelector('[data-consent="choose"]');
        if (choose) choose.setAttribute('aria-expanded', show ? 'true' : 'false');
        updateOffset();
    }

    function hideBanner() {
        if (!banner) return;
        banner.hidden = true;
        document.body.classList.remove('ph-consent-open');
        updateOffset();
        if (lastFocused && lastFocused.focus && document.contains(lastFocused)) {
            try { lastFocused.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }
    }

    function decide(analytics, marketing) {
        var previous = { analytics: state.analytics, marketing: state.marketing };
        var choice = saveChoice(analytics, marketing);
        log('Choice saved:', JSON.stringify(choice));
        hideBanner();
        applyChoice(choice, previous);
    }

    function addFooterLinks() {
        var spots = document.querySelectorAll('.footer__legal');
        Array.prototype.forEach.call(spots, function (spot) {
            if (spot.querySelector('.ph-cookie-settings')) return;
            var b = el('button', { 'type': 'button', 'class': 'ph-cookie-settings' }, 'Cookie settings');
            b.addEventListener('click', function () { showBanner(true); });
            var privacy = spot.querySelector('a[href*="privacy"]');
            if (privacy && privacy.nextSibling) spot.insertBefore(b, privacy.nextSibling);
            else spot.appendChild(b);
        });
    }

    function init() {
        addFooterLinks();
        log('Host ' + location.hostname + ' is ' + (isProduction ? 'production: real GA4/Meta IDs may load after consent.' : 'a preview/non-production host: real GA4 and Meta Pixel are never loaded.'));
        var stored = readChoice();
        if (stored) {
            applyChoice(stored, { analytics: false, marketing: false });
        } else {
            showBanner(false);
            log('No saved choice: banner shown, nothing optional loaded.');
        }
        window.addEventListener('resize', updateOffset);
    }

    // Small public API (used by the footer link and for testing)
    window.PeakHealthConsent = {
        open: function () { showBanner(true); },
        get: readChoice,
        isProductionHost: function () { return isProduction; }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
