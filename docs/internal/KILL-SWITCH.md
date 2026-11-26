# Kill-Switch: Emergency Pause System

## Overview

A single global control per location: **one boolean custom value that instantly pauses ALL outbound workflows.**

**Design principle:** It's an emergency brake, not a setting. Big red button on the dashboard. No ceremony, no code, no waiting. Click → all outbound stops immediately.

---

## Architecture

### Custom Value: `all_outbound_paused`

```json
{
  "all_outbound_paused": {
    "type": "boolean",
    "default": false,
    "description": "Emergency kill switch. When true, all outbound is paused immediately."
  }
}
```

**Behavior when `all_outbound_paused = true`:**
- Every outbound workflow (email, SMS, WhatsApp, calls) skips the send step.
- Instead, logs `type: "PAUSED"` + reason.
- Affiliate receives an alert: "All outbound is paused."
- Workflows continue to run (e.g., inbound replies still process), but no sends go out.

**Behavior when `all_outbound_paused = false`:**
- Outbound workflows proceed normally (subject to demo mode + DND checks).

---

## UI: Big Red Button

On the affiliate's **Start Here dashboard**, add a prominent "Safety Controls" card:

```html
<div class="safety-controls">
  <h3>🚨 Outbound Control</h3>
  
  <div class="status-display">
    <p id="outbound-status">
      <strong>Status:</strong> <span id="status-value">ACTIVE</span>
    </p>
    <p id="status-details">
      Workflows can send to real contacts.
      <small>(Demo mode: {{custom_values.demo_mode_enabled ? 'ON' : 'OFF'}})</small>
    </p>
  </div>
  
  <div class="control-buttons">
    <button 
      id="pause-all-btn" 
      class="btn btn-danger btn-lg"
      onclick="pauseAllOutbound()"
      style="display: {{ custom_values.all_outbound_paused ? 'none' : 'block' }};"
    >
      🛑 PAUSE ALL OUTBOUND (Emergency)
    </button>
    
    <button 
      id="resume-btn" 
      class="btn btn-success btn-lg"
      onclick="resumeOutbound()"
      style="display: {{ custom_values.all_outbound_paused ? 'block' : 'none' }};"
    >
      ▶️ RESUME OUTBOUND
    </button>
  </div>
  
  <div id="alert-box" class="alert alert-danger" 
       style="display: {{ custom_values.all_outbound_paused ? 'block' : 'none' }};">
    <strong>⚠️ All Outbound Paused</strong>
    <p>No emails, SMS, WhatsApp, or calls will be sent.</p>
    <p>Paused at: <code>{{custom_values.all_outbound_paused_at}}</code></p>
    {{ if custom_values.all_outbound_paused_reason }}
    <p>Reason: <em>{{custom_values.all_outbound_paused_reason}}</em></p>
    {{ end }}
    <p>[Click "RESUME OUTBOUND" button above to re-enable]</p>
  </div>
</div>
```

**JavaScript:**
```javascript
async function pauseAllOutbound() {
  const confirmed = confirm(
    "⚠️ PAUSE ALL OUTBOUND\n\n" +
    "All emails, SMS, WhatsApp, and calls will be blocked immediately.\n\n" +
    "Click 'OK' to confirm."
  );
  
  if (!confirmed) return;
  
  const reason = prompt("Reason for pause (optional):");
  
  await fetch("/api/safety/pause-all", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      reason: reason || null,
    }),
  });
  
  location.reload();
}

async function resumeOutbound() {
  const confirmed = confirm(
    "Resume outbound?\n\n" +
    "Workflows can send to real contacts again."
  );
  
  if (!confirmed) return;
  
  await fetch("/api/safety/resume-outbound", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  
  location.reload();
}
```

---

## Workflow Integration

### Every Outbound Workflow: Add This FIRST

```yaml
Step: Gate — All Outbound Paused?
Type: if_else
Name: "Check Emergency Pause"

Conditions:
  - Custom Value: all_outbound_paused
    Operator: equals
    Value: true

Then (Paused):
  - Log to: suppression_logs
      Fields:
        type: "PAUSED"
        reason: "Emergency pause (all_outbound_paused)"
        reason_detail: "{{custom_values.all_outbound_paused_reason}}"
        paused_at: "{{custom_values.all_outbound_paused_at}}"
  
  - Tag Contact: "paused-outbound-{{date}}"
  
  - Internal Notification:
      Title: "⚠️ Outbound Paused"
      Message: "Workflow {{workflow.name}} paused (emergency kill switch active)"
      Priority: HIGH
  
  - Stop Workflow (do NOT proceed to send)

Else (Active):
  - Proceed to next step
```

### Fallback: Scheduled "Pause Check"

For workflows that run for extended periods (e.g., multi-day sequences), add a periodic check:

```yaml
Every 5 minutes:
  - Check: if custom_values.all_outbound_paused changed to true?
    
    If yes:
      - Stop all in-flight workflow actions
      - Log "paused"
      - Send alert to affiliate: "Workflow paused mid-execution"
```

---

## API / Programmatic Control

### Enable Kill Switch

```typescript
async function pauseAllOutbound(
  ctx: GHLContext,
  locationId: string,
  affiliateName: string,
  reason?: string
): Promise<void> {
  const now = new Date();
  
  await updateCustomValues(ctx, locationId, {
    all_outbound_paused: true,
    all_outbound_paused_at: now.toISOString(),
    all_outbound_paused_by: affiliateName,
    all_outbound_paused_reason: reason || null,
  });
  
  // Log the event
  await logEvent({
    type: "KILL_SWITCH_ACTIVATED",
    locationId,
    affiliateName,
    reason,
    timestamp: now.toISOString(),
  });
  
  // Send alert email to affiliate
  await sendEmail(ctx, {
    to: affiliateEmail,
    subject: "🛑 All Outbound Paused (Emergency Kill Switch)",
    html: `
      <h2>All Outbound Paused</h2>
      <p>All emails, SMS, WhatsApp, and calls are now blocked.</p>
      <p><strong>Paused at:</strong> ${now.toISOString()}</p>
      ${reason ? `<p><strong>Reason:</strong> ${reason}</p>` : ""}
      <p><strong>To resume:</strong> Click "RESUME OUTBOUND" in your Start Here dashboard.</p>
      <p><small>This is an emergency control. All workflows continue to run, but no messages are sent.</small></p>
    `,
  });
  
  // Send Slack alert (if configured)
  if (ctx.slackWebhookUrl) {
    await fetch(ctx.slackWebhookUrl, {
      method: "POST",
      body: JSON.stringify({
        text: `🛑 *Kill Switch Activated*\nAffiliate: ${affiliateName}\nReason: ${reason || "Not specified"}`,
        color: "danger",
      }),
    });
  }
}
```

### Disable Kill Switch

```typescript
async function resumeOutbound(
  ctx: GHLContext,
  locationId: string,
  affiliateName: string
): Promise<void> {
  const now = new Date();
  
  const customValues = await getCustomValues(ctx, locationId);
  const pauseDuration = now.getTime() - new Date(customValues.all_outbound_paused_at).getTime();
  
  await updateCustomValues(ctx, locationId, {
    all_outbound_paused: false,
    all_outbound_paused_at: null,
    all_outbound_paused_by: null,
    all_outbound_paused_reason: null,
  });
  
  // Log the event
  await logEvent({
    type: "KILL_SWITCH_DEACTIVATED",
    locationId,
    affiliateName,
    pausedFor: pauseDuration,
    timestamp: now.toISOString(),
  });
  
  // Send confirmation email
  await sendEmail(ctx, {
    to: affiliateEmail,
    subject: "✓ Outbound Resumed",
    html: `
      <h2>Outbound Resumed</h2>
      <p>All workflows can now send to real contacts again.</p>
      <p><strong>Paused for:</strong> ${formatDuration(pauseDuration)}</p>
      <p><strong>Resumed at:</strong> ${now.toISOString()}</p>
      <p>If you notice any issues, contact support.</p>
    `,
  });
}
```

---

## CLI Commands

```bash
# Check kill-switch status
rlu-ghl safety status
  Output:
    All Outbound Paused: NO
    Demo Mode: ENABLED
    Last safety event: Demo mode enabled (2026-08-01 10:30:00)

# Activate kill switch (from CLI)
rlu-ghl safety pause-all [--reason "Investigating issues"]
  Output:
    ✓ All outbound paused
    ⏰ Paused at: 2026-08-10T14:30:00Z
    Alert sent to: affiliate@example.com

# Resume outbound (from CLI)
rlu-ghl safety resume
  Output:
    ✓ Outbound resumed
    ⏰ Paused for: 15 minutes
    Alert sent to: affiliate@example.com

# View safety events
rlu-ghl safety logs [--limit 20]
  Output:
    Type                      Timestamp              Duration
    ─────────────────────────────────────────────────────────
    KILL_SWITCH_ACTIVATED     2026-08-10T14:30Z      —
    KILL_SWITCH_DEACTIVATED   2026-08-10T14:45Z      15m
    KILL_SWITCH_ACTIVATED     2026-08-09T09:15Z      22h 30m
```

---

## Monitoring & Alerts

### Dashboard Widget: Kill Switch Status

```
┌─────────────────────────────────┐
│ 🚨 Outbound Control Status      │
├─────────────────────────────────┤
│ Status: ACTIVE                  │
│ Demo Mode: ENABLED              │
│ Last Pause: 2026-08-09 09:15Z   │
│ Paused For: 22 hours 30 minutes │
│ Resumed By: Support             │
└─────────────────────────────────┘
```

### Email Alert Template

**When kill switch is activated:**
```
Subject: 🛑 All Outbound Paused (Emergency Kill Switch)

Your affiliate has activated the emergency kill switch.

Details:
  Activated at: 2026-08-10T14:30:00Z
  Reason: "Investigating high bounce rate"
  
Status:
  ✓ All emails paused
  ✓ All SMS paused
  ✓ All WhatsApp paused
  ✓ All calls paused
  
Action Required:
  Once the issue is resolved, re-enable outbound using:
  - GHL Dashboard: Click "RESUME OUTBOUND"
  - CLI: rlu-ghl safety resume
  - API: POST /api/safety/resume-outbound
```

**When kill switch is resumed:**
```
Subject: ✓ Outbound Resumed

All outbound has been resumed.

Details:
  Paused At: 2026-08-10T14:30:00Z
  Resumed At: 2026-08-10T14:45:00Z
  Duration: 15 minutes
  
Status:
  ✓ All emails can send
  ✓ All SMS can send
  ✓ All WhatsApp can send
  ✓ All calls can send
```

---

## Automatic Kill-Switch Triggers (Optional)

For extra safety, auto-activate kill switch on:

```typescript
// High bounce rate
async function checkBounceRate(ctx: GHLContext, locationId: string) {
  const bounces = await countBounces(ctx, {
    since: "24h",
    locationId,
  });
  
  const sends = await countSends(ctx, {
    since: "24h",
    locationId,
  });
  
  const bounceRate = bounces / sends;
  
  if (bounceRate > 0.3) { // >30% bounce rate
    await pauseAllOutbound(ctx, locationId, "System", `High bounce rate: ${(bounceRate * 100).toFixed(1)}%`);
  }
}

// High complaint rate (Abuse reports)
async function checkComplaintRate(ctx: GHLContext, locationId: string) {
  const complaints = await countComplaints(ctx, {
    since: "24h",
    locationId,
  });
  
  if (complaints > 5) { // More than 5 complaints in a day
    await pauseAllOutbound(ctx, locationId, "System", `High complaint rate: ${complaints} reports`);
  }
}

// Scheduled: Check every hour
app.get("/api/safety/auto-check", async (req, res) => {
  const locations = await getAllLocations();
  
  for (const loc of locations) {
    await checkBounceRate(ctx, loc.id);
    await checkComplaintRate(ctx, loc.id);
  }
  
  res.json({ checked: locations.length });
});
```

---

## Testing

```typescript
// tests/kill-switch.test.ts

describe("Kill Switch", () => {
  it("pauses all outbound when activated", async () => {
    // Activate kill switch
    await pauseAllOutbound(ctx, locationId, "Tester", "Testing");
    
    // Try to send email
    const emailResult = await sendEmail(ctx, {
      to: contact.email,
      subject: "Test",
      body: "Message",
    });
    
    expect(emailResult.paused).toBe(true);
    expect(emailResult.logs.type).toBe("PAUSED");
  });
  
  it("resumes outbound when deactivated", async () => {
    // Activate, then deactivate
    await pauseAllOutbound(ctx, locationId, "Tester", "Testing");
    await resumeOutbound(ctx, locationId, "Tester");
    
    // Try to send email
    const emailResult = await sendEmail(ctx, {
      to: contact.email,
      subject: "Test",
      body: "Message",
    });
    
    expect(emailResult.paused).toBe(false);
  });
  
  it("logs kill switch events", async () => {
    await pauseAllOutbound(ctx, locationId, "Tester", "Testing");
    
    const logs = await listSafetyEvents(ctx, locationId);
    const lastEvent = logs[0];
    
    expect(lastEvent.type).toBe("KILL_SWITCH_ACTIVATED");
    expect(lastEvent.affiliateName).toBe("Tester");
  });
  
  it("sends alert emails on pause/resume", async () => {
    await pauseAllOutbound(ctx, locationId, "Tester");
    
    const emails = await listSentEmails(ctx, { to: affiliateEmail });
    const pauseAlert = emails.find(e => e.subject.includes("All Outbound Paused"));
    
    expect(pauseAlert).toBeDefined();
    expect(pauseAlert.body).toMatch(/kill switch/i);
  });
  
  it("auto-pauses on high bounce rate", async () => {
    // Simulate 40% bounce rate
    for (let i = 0; i < 10; i++) {
      if (i < 4) {
        await simulateBounce(ctx, locationId);
      } else {
        await simulateSuccess(ctx, locationId);
      }
    }
    
    await checkBounceRate(ctx, locationId);
    
    const customValues = await getCustomValues(ctx, locationId);
    expect(customValues.all_outbound_paused).toBe(true);
  });
});
```

---

## Non-Destructive Design

**Why the kill switch is safe:**

1. **No message deletion** — All sent emails stay in the inbox. Pause doesn't unsend.
2. **Workflows still run** — Inbound replies still trigger workflows. Only outbound is blocked.
3. **Reversible** — One click to resume. No waiting for approval.
4. **Logged** — Every pause/resume is timestamped + auditable.
5. **No data loss** — All workflow data stays intact. Pause doesn't delete anything.

This is an **operational control**, not a data-destructive operation.
