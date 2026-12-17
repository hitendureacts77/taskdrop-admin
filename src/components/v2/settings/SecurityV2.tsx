import * as v2 from '@/components/v2/ui';
import { MfaPanel } from '@/components/MfaPanel';
import { isPhoneAddress } from '@/lib/phone-address';
import type { AppEnvironment } from '@/lib/environment';
import type { MfaState } from '@/lib/mfa';
import { roleLabel, type StaffRole } from '@/lib/staff-roles';
import { SettingsHead } from './SettingsHead';

/**
 * v2 My security (design security, F443–F446). The authenticator code is switched by the setting behind
 * moneyMfaGate (lib/mfa.ts): off on staging while testing (owner, 24 Oct), to be on for the real admin before launch.
 * This card says which one is true here, in plain words (plan 1.41). When it is on, MfaPanel (set up, verify) shows so
 * nobody is locked out.
 */
export function SecurityV2({ email, role, state, idleMinutes, sessionHours, env }: { email: string | null; role: StaffRole; state: MfaState; idleMinutes: number; sessionHours: number; env: AppEnvironment }) {
  return (
    <>
      <SettingsHead active="/security" role={role} sub="Your own sign-in." />
      {state.required && !state.verified ? (
        <v2.Note tone="gold" title="Money actions are locked for this session.">
          Refunds, payouts, dispute decisions, settings and admin roles need a code from your authenticator app. Enter it below.
        </v2.Note>
      ) : null}
      <v2.Grid cols={2}>
        <v2.Card title="Your sign-in">
          <v2.KV
            rows={[
              ['Signed in as', email ?? 'Your account'],
              ['With', isPhoneAddress(email) ? '@username and password' : email ? 'Google' : '@username and password'],
              ['Role', roleLabel(role)],
              ['This session', `Lasts up to ${sessionHours} hours`],
              ['Idle sign-out', `After ${idleMinutes} minutes without activity`],
            ]}
          />
        </v2.Card>
        <v2.Card
          title={
            <>
              Authenticator app {state.required ? null : <v2.OffTag />}
            </>
          }
        >
          {state.required ? (
            <MfaPanel {...state} />
          ) : (
            <>
              <p className="wp8a-m0">
                {env === 'production'
                  ? 'The authenticator code is switched off here. Money actions need only the confirm box.'
                  : 'On this test copy the authenticator code is switched off while we test, so money actions need only the confirm box. The biggest ones (refunds, payouts, deleting, kill switches) ask you to type a word or the amount.'}
              </p>
              {env === 'production' ? (
                <v2.Note tone="red" title="This is the real admin and the code is off.">
                  Turn on the authenticator code before real money moves. Only a full admin can switch it on.
                </v2.Note>
              ) : (
                <v2.Note tone="blue" title="Before launch it is switched on for the real admin.">
                  You will not need it here.
                </v2.Note>
              )}
              <div className="wp8a-small wp8a-mt">
                <b>When it is on:</b>
              </div>
              <ol className="v2-muted wp8a-small wp8a-ol">
                <li>Each person sets up an authenticator app on this page once: scan a QR code (or type the key by hand).</li>
                <li>Type the 6-digit code to finish.</li>
                <li>Money actions then ask for a code once per session (“Unlock money actions” appears in the top bar).</li>
              </ol>
            </>
          )}
        </v2.Card>
      </v2.Grid>
    </>
  );
}
