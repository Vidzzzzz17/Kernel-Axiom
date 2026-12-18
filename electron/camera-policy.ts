/** One explicit camera-only grant for one focused overlay; no microphone, no reusable permission. */
export class CameraGrant {
  private grant: { panelId: number; expires: number; permissionGranted: boolean; active: boolean } | undefined;
  get pendingOrActive() { return !!this.grant; }
  prepare(panelId: number, focused: boolean, now=Date.now()) {
    if (!focused || this.grant) throw new Error("Camera permission is unavailable. Stop the current share first.");
    this.grant={panelId,expires:now+15_000,permissionGranted:false,active:false};
  }
  permit(panelId: number, focused: boolean, types: readonly string[], now=Date.now()) {
    const grant=this.grant;
    if (!grant || grant.panelId!==panelId || !focused || now>grant.expires || grant.permissionGranted ||
        types.length!==1 || types[0]!=="video") return false;
    grant.permissionGranted=true;
    return true;
  }
  ready(panelId: number, focused: boolean, now=Date.now()) {
    const grant=this.grant;
    if (!grant?.permissionGranted || grant.panelId!==panelId || !focused || now>grant.expires || grant.active) {
      throw new Error("Camera permission stopped or expired.");
    }
    grant.active=true;
  }
  active(panelId: number, focused: boolean) {
    return !!(this.grant?.active && this.grant.panelId===panelId && focused);
  }
  stop() { this.grant=undefined; }
}
