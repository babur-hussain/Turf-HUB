import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Optional,
  Post,
  Query,
  Req,
  Res,
  Headers,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { AuthService, UserSessionProfile } from './auth.service';
import { LogoutDto } from './dto/logout.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('auth')
@ApiBearerAuth('firebase-auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private normalizePhone(rawPhone?: string): string {
    const trimmed = (rawPhone || '').trim();
    const digits = trimmed.replace(/\D/g, '');
    if (/^[6-9]\d{9}$/.test(digits) && (!trimmed.startsWith('+') || trimmed.startsWith('+91'))) {
      return `+91${digits}`;
    }
    if (/^\+[1-9]\d{7,14}$/.test(trimmed)) {
      return trimmed;
    }
    throw new BadRequestException({
      code: 'INVALID_PHONE_NUMBER',
      message: 'Please provide a valid mobile number in E.164 or 10-digit format.',
    });
  }

  private sanitizeRedirectUrl(rawUrl?: string): string {
    const trimmed = (rawUrl || '').trim();
    if (!trimmed) {
      throw new BadRequestException({
        code: 'INVALID_REDIRECT_URL',
        message: 'redirectUrl is required.',
      });
    }

    const isProd =
      this.config?.get('NODE_ENV') === 'production' || process.env.NODE_ENV === 'production';

    const allowedPrefixes = ['turfhub-player://', 'turfhub-owner://', 'https://turfhost.lfvs.in/'];
    if (!isProd) {
      allowedPrefixes.push(
        'exp://',
        'http://localhost:',
        'http://127.0.0.1:',
        'https://localhost:',
      );
    }

    const isAllowed = allowedPrefixes.some(prefix => trimmed.startsWith(prefix));
    if (!isAllowed) {
      throw new BadRequestException({
        code: 'INVALID_REDIRECT_URL',
        message: 'Disallowed mobile auth callback URL.',
      });
    }
    return trimmed;
  }

  private escapeHtml(str: string): string {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  @Public()
  @Get('phone-verify')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Hosted Firebase reCAPTCHA & Phone OTP dispatch page for mobile apps',
    description:
      'Solves Firebase reCAPTCHA inside Chrome Custom Tabs / ASWebAuthenticationSession, dispatches a real SMS via Firebase Identity Toolkit, and redirects back to the mobile app with verificationId.',
  })
  getPhoneVerifyPage(
    @Query('phone') rawPhone: string,
    @Query('redirectUrl') rawRedirectUrl: string | undefined,
    @Res() res: Response,
    @Query('embed') embed?: string,
    @Query('tokenOnly') tokenOnly?: string,
  ) {
    const isEmbed = embed === '1';
    const isTokenOnly = tokenOnly === '1';
    const e164Phone = this.normalizePhone(rawPhone);
    const safeRedirectUrl = isEmbed
      ? rawRedirectUrl
        ? this.sanitizeRedirectUrl(rawRedirectUrl)
        : ''
      : this.sanitizeRedirectUrl(rawRedirectUrl);

    const apiKey =
      this.config?.get<string>('FIREBASE_WEB_API_KEY') ||
      process.env.FIREBASE_WEB_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      '';
    const projectId =
      this.config?.get<string>('FIREBASE_PROJECT_ID') ||
      process.env.FIREBASE_PROJECT_ID ||
      'turfhub-28d92';
    const authDomain =
      this.config?.get<string>('FIREBASE_AUTH_DOMAIN') ||
      process.env.FIREBASE_AUTH_DOMAIN ||
      `${projectId}.firebaseapp.com`;
    const appId =
      this.config?.get<string>('FIREBASE_WEB_APP_ID') ||
      process.env.FIREBASE_WEB_APP_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
      '';

    if (!apiKey) {
      throw new ServiceUnavailableException({
        code: 'FIREBASE_WEB_CONFIG_MISSING',
        message:
          'FIREBASE_WEB_API_KEY is not configured on the API server. Configure FIREBASE_WEB_API_KEY or use turfhost.lfvs.in/phone-verify.',
      });
    }

    const cfgJson = JSON.stringify({
      phone: e164Phone,
      redirectUrl: safeRedirectUrl,
      embed: isEmbed,
      tokenOnly: isTokenOnly,
      firebaseConfig: {
        apiKey,
        authDomain,
        projectId,
        ...(appId ? { appId } : {}),
      },
    }).replace(/</g, '\\u003c');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'unsafe-inline' https://www.gstatic.com https://www.google.com https://apis.google.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://www.google.com; frame-src https://www.google.com https://recaptcha.google.com https://${authDomain}; img-src 'self' data: https:; frame-ancestors 'none'; base-uri 'none';`,
    );

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>Verify Phone Number - TurfHub</title>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0B0F19;
      color: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: #131B2E;
      border: 1px solid #1F2937;
      border-radius: 20px;
      padding: 28px 22px;
      text-align: center;
    }
    .title { font-size: 20px; font-weight: 800; margin-bottom: 8px; }
    .sub { font-size: 14px; color: #9CA3AF; line-height: 1.5; margin-bottom: 20px; }
    .phone { color: #34D399; font-weight: 700; }
    #recaptcha-container { display: flex; justify-content: center; margin: 16px 0; min-height: 78px; }
    .status {
      font-size: 13px;
      padding: 10px 14px;
      border-radius: 10px;
      background: rgba(16, 185, 129, 0.12);
      color: #6EE7B7;
      margin-bottom: 16px;
    }
    .status.error {
      background: rgba(239, 68, 68, 0.15);
      color: #FCA5A5;
    }
    .btn {
      width: 100%;
      padding: 13px 16px;
      border-radius: 12px;
      border: 1px solid #374151;
      background: transparent;
      color: #D1D5DB;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      margin-top: 8px;
    }
    .btn-primary {
      background: #10B981;
      border-color: #10B981;
      color: #062E22;
      font-weight: 700;
      display: none;
    }
  </style>
</head>
<body>
  <div class="card">
    <h1 class="title">Security Check</h1>
    <p class="sub">Verifying request to send an SMS code to <span class="phone">${this.escapeHtml(e164Phone)}</span></p>
    <div id="statusBox" class="status">Complete the security check below to receive your SMS OTP.</div>
    <div id="recaptcha-container"></div>
    <button id="retryBtn" class="btn btn-primary" onclick="startVerification()">Retry Verification</button>
    <button class="btn" onclick="cancelAndReturn()">Cancel &amp; Return to App</button>
  </div>
  <script>
    var CFG = ${cfgJson};
    var statusBox = document.getElementById('statusBox');
    var retryBtn = document.getElementById('retryBtn');
    var verifier = null;

    function buildCallback(params) {
      var sep = CFG.redirectUrl.indexOf('?') === -1 ? '?' : '&';
      var parts = [];
      for (var k in params) {
        if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined) {
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
        }
      }
      return CFG.redirectUrl + sep + parts.join('&');
    }

    function postToNative(payload) {
      try {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
          return true;
        }
      } catch (_) {}
      return false;
    }

    function cancelAndReturn() {
      if (CFG.embed && postToNative({ type: 'verification_cancelled' })) {
        return;
      }
      if (CFG.redirectUrl) {
        window.location.replace(buildCallback({ cancelled: '1' }));
      }
    }

    function setError(msg) {
      statusBox.className = 'status error';
      statusBox.textContent = msg;
      retryBtn.style.display = 'block';
      if (CFG.embed) {
        postToNative({ type: 'verification_error', message: msg });
      }
    }

    var challengeInterval = null;
    function startChallengeWatcher() {
      if (!CFG.embed) return;
      if (challengeInterval) clearInterval(challengeInterval);
      var notified = false;
      challengeInterval = setInterval(function() {
        if (notified) return;
        var frames = document.querySelectorAll('iframe[src*="recaptcha"][src*="bframe"]');
        for (var i = 0; i < frames.length; i++) {
          var el = frames[i];
          var rect = el.getBoundingClientRect();
          var st = window.getComputedStyle(el);
          if (rect.width > 120 && rect.height > 120 && st.visibility !== 'hidden' && st.display !== 'none') {
            notified = true;
            clearInterval(challengeInterval);
            postToNative({ type: 'recaptcha_challenge_visible' });
            return;
          }
        }
      }, 250);
    }

    function startVerification() {
      retryBtn.style.display = 'none';
      statusBox.className = 'status';
      statusBox.textContent = CFG.embed
        ? 'Completing security verification...'
        : 'Complete the security check below to receive your SMS OTP.';
      try {
        if (!firebase.apps.length) {
          firebase.initializeApp(CFG.firebaseConfig);
        }
        if (verifier) {
          try { verifier.clear(); } catch (_) {}
          document.getElementById('recaptcha-container').innerHTML = '';
        }
        startChallengeWatcher();
        verifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
          size: CFG.embed ? 'invisible' : 'normal',
          callback: function(token) {
            statusBox.className = 'status';
            statusBox.textContent = 'Sending verification code via SMS...';
            if (CFG.embed && CFG.tokenOnly && token) {
              postToNative({ type: 'recaptcha_token', token: token });
            }
          },
          'expired-callback': function() {
            setError('Security check expired. Please try again.');
          }
        });
        verifier.render().then(function() {
          if (CFG.embed && CFG.tokenOnly) {
            return verifier.verify().then(function(token) {
              if (postToNative({ type: 'recaptcha_token', token: token })) {
                return;
              }
              throw new Error('In-app verification bridge unavailable.');
            });
          }
          var provider = new firebase.auth.PhoneAuthProvider();
          return provider.verifyPhoneNumber(CFG.phone, verifier).then(function(verificationId) {
            statusBox.textContent = 'Code sent! Returning to app...';
            if (CFG.embed && postToNative({ type: 'verification_id', verificationId: verificationId })) {
              return;
            }
            window.location.replace(buildCallback({ verificationId: verificationId, status: 'sent' }));
          });
        }).catch(function(err) {
          setError((err && err.message) ? err.message : 'Unable to send SMS code.');
        });
      } catch (e) {
        setError((e && e.message) ? e.message : 'Failed to initialize security check.');
      }
    }

    window.addEventListener('DOMContentLoaded', startVerification);
  </script>
</body>
</html>`;

    res.send(html);
  }

  @Post('session')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({
    summary: 'Initialize or update session from Firebase ID Token',
    description:
      'Called by clients right after Firebase phone/social login. Idempotently creates or updates the user profile and returns platform roles and memberships.',
  })
  @ApiResponse({
    status: 200,
    description: 'User profile retrieved or initialized successfully',
  })
  async createSession(@Req() req: any): Promise<UserSessionProfile> {
    const firebaseUser = req.firebaseUser;
    return this.authService.createOrUpdateSession(firebaseUser);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({
    summary: 'Logout user session',
    description:
      'Removes provided FCM token. If allDevices is true, revokes all Firebase refresh tokens.',
  })
  @ApiResponse({
    status: 200,
    description: 'Logged out successfully',
  })
  async logout(
    @CurrentUser() user: any,
    @Body() dto: LogoutDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.authService.logout(user, dto, ip, userAgent);
  }
}
