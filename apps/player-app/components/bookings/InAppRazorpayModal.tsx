import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DomWebView } from '@expo/dom-webview';
import { ShieldCheck, X } from 'lucide-react-native';
import {
  ALL_SUPPORTED_ORIENTATIONS,
  Text,
  haptic,
  mobileApi,
  useResponsiveLayout,
  useTheme,
} from '@turfhub/mobile-core';

export type CheckoutDismissOutcome = 'paused' | 'cancelled' | 'expired';

/**
 * Builds the hosted Razorpay checkout URL. In production, routes through the
 * Razorpay-approved website domain (`https://www.turfhost.tech`) so Razorpay
 * live keys never fail domain verification (`server.turfhub.lfvs.in` proxy).
 */
export function buildHostedCheckoutUrl(
  bookingId: string,
  redirectUrl: string,
  checkoutToken?: string,
): string {
  const apiBase = (process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1').replace(
    /\/+$/,
    '',
  );
  const isLocalApi = /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:|\/|$)/i.test(apiBase);
  const checkoutOrigin = (
    process.env.EXPO_PUBLIC_CHECKOUT_WEB_ORIGIN ||
    (isLocalApi ? apiBase.replace(/\/v\d+.*$/, '') : 'https://www.turfhost.tech')
  ).replace(/\/+$/, '');
  const tokenQuery = checkoutToken ? `&token=${encodeURIComponent(checkoutToken)}` : '';
  return `${checkoutOrigin}/v1/bookings/${bookingId}/checkout-page?redirectUrl=${encodeURIComponent(redirectUrl)}${tokenQuery}`;
}

export interface InAppRazorpayModalProps {
  visible: boolean;
  bookingId: string | null;
  checkoutUrl: string | null;
  onConfirmed: (bookingId: string) => void;
  onDismiss: (outcome: CheckoutDismissOutcome) => void;
}

interface PaymentStatusResponse {
  status: string;
  isConfirmed?: boolean;
  holdActive?: boolean;
}

const UPI_INTENT_REGEX = /^(upi|tez|phonepe|paytmmp|gpay|bhim|credpay|amazonpay|whatsapp|intent):/i;

function resolveLaunchableUpiUrl(rawUrl: string): string {
  if (!/^intent:\/\//i.test(rawUrl)) {
    return rawUrl;
  }
  const hashIdx = rawUrl.indexOf('#Intent;');
  const body =
    hashIdx !== -1 ? rawUrl.slice('intent://'.length, hashIdx) : rawUrl.slice('intent://'.length);
  const fragment = hashIdx !== -1 ? rawUrl.slice(hashIdx) : '';
  const schemeMatch = /;scheme=([^;]+)/i.exec(fragment);
  const scheme = schemeMatch?.[1] || 'upi';
  return `${scheme}://${body}`;
}

/**
 * Injected before page scripts execute so Razorpay Checkout has safe WebStorage,
 * external UPI app intents route out of the WebView cleanly without leaving the
 * app for a browser, and backend checkout-page actions communicate via postMessage.
 */
const BRIDGE_BEFORE_LOAD_JS = `
(function() {
  if (window.__turfhubInAppBridge) return;
  window.__turfhubInAppBridge = true;

  function postToRN(type, payload) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, payload || {})));
        return true;
      }
    } catch (_) {}
    return false;
  }
  window.__turfhubPostToRN = postToRN;

  function ensureStorage(prop) {
    try {
      var s = window[prop];
      var k = '__th_probe__';
      s.setItem(k, '1');
      s.removeItem(k);
    } catch (_) {
      var mem = Object.create(null);
      var shim = {
        getItem: function(k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
        setItem: function(k, v) { mem[String(k)] = String(v); },
        removeItem: function(k) { delete mem[String(k)]; },
        clear: function() { mem = Object.create(null); },
        key: function(i) { return Object.keys(mem)[i] || null; },
        get length() { return Object.keys(mem).length; }
      };
      try { Object.defineProperty(window, prop, { value: shim, configurable: true }); } catch (__) {}
    }
  }
  ensureStorage('localStorage');
  ensureStorage('sessionStorage');

  var intentRe = /^(upi|tez|phonepe|paytmmp|gpay|bhim|credpay|amazonpay|whatsapp|intent):/i;

  function isAppRedirectHref(href) {
    if (!href) return false;
    return /^(turfhub|exp|exps):/i.test(href) || /[?&]status=(success|cancelled|expired|verifying)/i.test(href);
  }

  function dispatchRedirectHref(href) {
    if (/status=success/i.test(href)) return postToRN('CHECKOUT_SUCCESS', { href: href });
    if (/status=cancelled/i.test(href)) return postToRN('CHECKOUT_CANCELLED', { href: href });
    if (/status=expired/i.test(href)) return postToRN('CHECKOUT_EXPIRED', { href: href });
    if (/status=verifying/i.test(href)) return postToRN('CHECKOUT_VERIFYING', { href: href });
    return postToRN('CHECKOUT_CLOSE', { href: href });
  }

  var origOpen = window.open;
  window.open = function(url, target, features) {
    var s = typeof url === 'string' ? url : '';
    if (intentRe.test(s)) {
      postToRN('OPEN_EXTERNAL_APP', { url: s });
      return null;
    }
    if (isAppRedirectHref(s)) {
      dispatchRedirectHref(s);
      return null;
    }
    return origOpen ? origOpen.call(window, url, target, features) : null;
  };

  document.addEventListener('click', function(e) {
    var target = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!target) return;
    var href = target.getAttribute('href') || '';
    if (intentRe.test(href)) {
      e.preventDefault();
      e.stopPropagation();
      postToRN('OPEN_EXTERNAL_APP', { url: href });
      return;
    }
    if (isAppRedirectHref(href)) {
      e.preventDefault();
      e.stopPropagation();
      dispatchRedirectHref(href);
    }
  }, true);

  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      var url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      var promise = origFetch(input, init);
      if (url.indexOf('/payment/cancel-public') !== -1) {
        promise.then(function(res) {
          return res.clone().json().then(function(data) {
            if (data && data.outcome === 'ALREADY_CONFIRMED') {
              postToRN('CHECKOUT_SUCCESS', { bookingCode: data.bookingCode });
            } else {
              postToRN('CHECKOUT_CANCELLED', {});
            }
          });
        }).catch(function() {
          postToRN('CHECKOUT_CANCELLED', {});
        });
      } else if (url.indexOf('/payment/sync-public') !== -1) {
        promise.then(function(res) {
          return res.clone().json().then(function(data) {
            if (data && (data.isConfirmed || data.status === 'CONFIRMED')) {
              postToRN('CHECKOUT_SUCCESS', { bookingCode: data.bookingCode });
            } else {
              postToRN('CHECKOUT_VERIFYING', {});
            }
          });
        }).catch(function() {
          postToRN('CHECKOUT_VERIFYING', {});
        });
      }
      return promise;
    };
  }
})();
true;
`;

/**
 * Injected after initial content load to announce readiness and detect static
 * status pages (already confirmed / cancelled / expired) rendered by /checkout-page.
 */
const BRIDGE_AFTER_LOAD_JS = `
(function() {
  var post = window.__turfhubPostToRN || function(type, payload) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, payload || {})));
      }
    } catch (_) {}
  };

  function inspectPageState() {
    if (document.getElementById('autoReturnAppBtn')) {
      post('CHECKOUT_SUCCESS', {});
      return;
    }
    var cardTitle = document.querySelector('.card .title');
    if (cardTitle && !document.querySelector('.checkout-card')) {
      var txt = (cardTitle.textContent || '').toLowerCase();
      if (txt.indexOf('confirmed') !== -1) post('CHECKOUT_SUCCESS', {});
      else if (txt.indexOf('cancelled') !== -1) post('CHECKOUT_CANCELLED', {});
      else if (txt.indexOf('expired') !== -1) post('CHECKOUT_EXPIRED', {});
    }
    var iframes = document.querySelectorAll('iframe[src]');
    for (var i = 0; i < iframes.length; i++) {
      var src = iframes[i].getAttribute('src') || '';
      if (/^(upi|tez|phonepe|paytmmp|gpay|bhim|credpay|amazonpay|whatsapp|intent):/i.test(src)) {
        post('OPEN_EXTERNAL_APP', { url: src });
        iframes[i].parentNode && iframes[i].parentNode.removeChild(iframes[i]);
      }
    }
  }

  post('CHECKOUT_READY', {});
  inspectPageState();

  try {
    var observer = new MutationObserver(inspectPageState);
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  } catch (_) {}
})();
true;
`;

export function InAppRazorpayModal({
  visible,
  bookingId,
  checkoutUrl,
  onConfirmed,
  onDismiss,
}: InAppRazorpayModalProps) {
  const { colors } = useTheme();
  const { isTablet } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const [loadingPage, setLoadingPage] = useState(true);
  const [verifyingOverlay, setVerifyingOverlay] = useState(false);

  const settledRef = useRef(false);
  const onConfirmedRef = useRef(onConfirmed);
  const onDismissRef = useRef(onDismiss);
  onConfirmedRef.current = onConfirmed;
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (visible) {
      settledRef.current = false;
      setLoadingPage(true);
      setVerifyingOverlay(false);
      // Fallback so spinner never stays stuck even if DOMContentLoaded fires early
      const fallback = setTimeout(() => setLoadingPage(false), 2500);
      return () => clearTimeout(fallback);
    }
  }, [visible, checkoutUrl]);

  const checkServerPaymentStatus = useCallback(
    async (refreshFromGateway: boolean): Promise<PaymentStatusResponse | null> => {
      if (!bookingId || settledRef.current) return null;
      try {
        const res = await mobileApi.get<PaymentStatusResponse>(
          `/bookings/${bookingId}/payment-status?refresh=${refreshFromGateway ? 'true' : 'false'}`,
        );
        if (settledRef.current) return res;
        if (res.isConfirmed || res.status === 'CONFIRMED') {
          settledRef.current = true;
          setVerifyingOverlay(false);
          onConfirmedRef.current(bookingId);
        } else if (res.status === 'CANCELLED') {
          settledRef.current = true;
          onDismissRef.current('cancelled');
        } else if (res.status === 'EXPIRED') {
          settledRef.current = true;
          onDismissRef.current('expired');
        }
        return res;
      } catch {
        return null;
      }
    },
    [bookingId],
  );

  // Poll backend every 2.5s (safely within 30 req/min API throttle) and on AppState resume
  useEffect(() => {
    if (!visible || !bookingId) return;

    const timer = setInterval(() => {
      void checkServerPaymentStatus(false);
    }, 2500);

    const sub = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') {
        void checkServerPaymentStatus(true);
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [visible, bookingId, checkServerPaymentStatus]);

  const handleConfirmClose = useCallback(() => {
    if (settledRef.current) return;
    haptic.selection();
    Alert.alert(
      'Pause Payment?',
      'Your 10-minute slot hold stays active so you can resume payment from your bookings anytime.',
      [
        { text: 'Keep Paying', style: 'cancel' },
        {
          text: 'Pause & Go Back',
          style: 'destructive',
          onPress: async () => {
            const res = await checkServerPaymentStatus(true);
            if (!settledRef.current && !(res?.isConfirmed || res?.status === 'CONFIRMED')) {
              settledRef.current = true;
              onDismissRef.current('paused');
            }
          },
        },
      ],
    );
  }, [checkServerPaymentStatus]);

  const handleWebViewMessage = useCallback(
    async (event: { nativeEvent: { url: string; title: string; data: string } }) => {
      const raw = event?.nativeEvent?.data;
      if (!raw) return;

      let msg: { type?: string; url?: string; description?: string } | null = null;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg?.type) return;

      switch (msg.type) {
        case 'CHECKOUT_READY':
          setLoadingPage(false);
          break;

        case 'CHECKOUT_SUCCESS':
          setVerifyingOverlay(true);
          // Verify authoritative server confirmation (backend webhook/sync-public) before navigating
          await checkServerPaymentStatus(true);
          if (!settledRef.current && bookingId) {
            setTimeout(() => {
              void checkServerPaymentStatus(true);
            }, 1200);
          }
          break;

        case 'CHECKOUT_VERIFYING':
          setVerifyingOverlay(true);
          await checkServerPaymentStatus(true);
          break;

        case 'CHECKOUT_CANCELLED':
          if (!settledRef.current) {
            settledRef.current = true;
            onDismissRef.current('cancelled');
          }
          break;

        case 'CHECKOUT_EXPIRED':
          if (!settledRef.current) {
            settledRef.current = true;
            onDismissRef.current('expired');
          }
          break;

        case 'CHECKOUT_CLOSE':
          await checkServerPaymentStatus(true);
          if (!settledRef.current) {
            settledRef.current = true;
            onDismissRef.current('paused');
          }
          break;

        case 'OPEN_EXTERNAL_APP':
          if (msg.url && UPI_INTENT_REGEX.test(msg.url)) {
            const launchUrl = resolveLaunchableUpiUrl(msg.url);
            Linking.openURL(launchUrl).catch(() => {
              Alert.alert(
                'UPI App Not Found',
                'Could not open that UPI app on this device. Please try UPI ID / QR or another payment method.',
              );
            });
          }
          break;

        case 'EXTERNAL_APP_NOT_FOUND':
          Alert.alert(
            'UPI App Not Found',
            'Could not open that UPI app on this device. Please try UPI ID / QR or another payment method.',
          );
          break;

        default:
          break;
      }
    },
    [bookingId, checkServerPaymentStatus],
  );

  if (!visible || !checkoutUrl) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      supportedOrientations={[...ALL_SUPPORTED_ORIENTATIONS]}
      onRequestClose={handleConfirmClose}
    >
      <View style={[styles.container, { backgroundColor: '#0B0F19' }]}>
        <View
          style={[
            styles.header,
            {
              // iPad pageSheet modal handles its own top offset inside a card window
              paddingTop:
                Platform.OS === 'ios'
                  ? isTablet
                    ? 14
                    : Math.max(insets.top, 12)
                  : Math.max(insets.top, 8),
              paddingLeft: Math.max(insets.left, 12),
              paddingRight: Math.max(insets.right, 12),
              borderBottomColor: '#1F2937',
              backgroundColor: '#0B0F19',
            },
          ]}
        >
          <TouchableOpacity
            onPress={handleConfirmClose}
            accessibilityRole="button"
            accessibilityLabel="Close checkout"
            style={styles.closeBtn}
            hitSlop={8}
          >
            <X size={20} color="#F3F4F6" />
          </TouchableOpacity>

          <View style={styles.titleWrap}>
            <ShieldCheck size={16} color={colors.primary} />
            <Text variant="bodyBold" style={styles.headerTitle}>
              Razorpay Secure Checkout
            </Text>
          </View>

          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.webViewWrap}>
          <DomWebView
            source={{ uri: checkoutUrl }}
            containerStyle={styles.webView}
            style={styles.webView}
            originWhitelist={['*']}
            nestedScrollEnabled
            injectedJavaScriptBeforeContentLoaded={BRIDGE_BEFORE_LOAD_JS}
            injectedJavaScript={BRIDGE_AFTER_LOAD_JS}
            onMessage={handleWebViewMessage}
          />

          {(loadingPage || verifyingOverlay) && (
            <View style={styles.overlay} pointerEvents="auto">
              <ActivityIndicator size="large" color={colors.primary} />
              <Text variant="body" style={styles.overlayTitle}>
                {verifyingOverlay ? 'Confirming your booking...' : 'Loading secure payment...'}
              </Text>
              <Text variant="caption" style={styles.overlaySub}>
                {verifyingOverlay
                  ? 'Verifying payment signature with server'
                  : 'Do not close this screen'}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#111827',
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    color: '#F3F4F6',
    fontWeight: '700',
  },
  headerSpacer: {
    width: 44,
  },
  webViewWrap: {
    flex: 1,
    position: 'relative',
  },
  webView: {
    flex: 1,
    backgroundColor: '#0B0F19',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 15, 25, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 10,
  },
  overlayTitle: {
    color: '#F9FAFB',
    fontWeight: '700',
    marginTop: 6,
  },
  overlaySub: {
    color: '#9CA3AF',
    textAlign: 'center',
  },
});
