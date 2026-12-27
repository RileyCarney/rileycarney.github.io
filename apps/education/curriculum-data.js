/* ==========================================================================
   apps/education/curriculum-data.js
   Dual-audience curriculum data teaching BOTH humans and AI agents how to
   complete practical tasks across IT, Programming, Mathematics, and Design.
   Zero external dependencies. UMD: window.EducationCurriculum / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.EducationCurriculum = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SUBJECT_IDS = Object.freeze(['it', 'programming', 'mathematics', 'design', 'social-media']);

  const SUBJECTS = Object.freeze({
    it: Object.freeze({
      id: 'it',
      name: 'IT',
      shortName: 'IT',
      description: 'Systems administration, networking, DNS/TLS triage, Linux ops, IAM hardening, and incident response playbooks.',
      accentHint: '#0f766e',
      subcategories: Object.freeze([
        'Networking & DNS',
        'Linux & Shell Ops',
        'Security & IAM',
        'Cloud & Incident Triage'
      ])
    }),
    programming: Object.freeze({
      id: 'programming',
      name: 'Programming',
      shortName: 'Programming',
      description: 'Algorithms, loop invariants, debugging, regression isolation, API design, and async concurrency playbooks.',
      accentHint: '#1d4ed8',
      subcategories: Object.freeze([
        'Algorithms & Data Structures',
        'Debugging & Testing',
        'APIs & Architecture',
        'Git & Refactoring'
      ])
    }),
    mathematics: Object.freeze({
      id: 'mathematics',
      name: 'Mathematics',
      shortName: 'Math',
      description: 'Linear algebra, Bayesian probability, gradient optimization, and formal proof playbooks with exact checks.',
      accentHint: '#7c3aed',
      subcategories: Object.freeze([
        'Linear Algebra',
        'Probability & Statistics',
        'Calculus & Optimization',
        'Discrete Math & Logic'
      ])
    }),
    design: Object.freeze({
      id: 'design',
      name: 'Design',
      shortName: 'Design',
      description: 'WCAG contrast remediation, design token architecture, fluid typographic grids, and accessible interaction specs.',
      accentHint: '#b45309',
      subcategories: Object.freeze([
        'Design Systems & Tokens',
        'Accessibility & Contrast',
        'Layout & Typography',
        'Interaction & Prototyping'
      ])
    }),
    'social-media': Object.freeze({
      id: 'social-media',
      name: 'Social Media',
      shortName: 'Social Media',
      description: 'Multi-platform content calendars, short-form video hooks & retention, UTM campaign attribution, and community moderation playbooks.',
      accentHint: '#be185d',
      subcategories: Object.freeze([
        'Content Strategy & Calendars',
        'Short-Form Video & Hooks',
        'Analytics & Attribution',
        'Community & Brand Safety'
      ])
    })
  });

  const LESSONS = [
    /* ======================================================================
       IT (4 Lessons)
       ====================================================================== */
    {
      id: 'it-dns-tls-triage',
      title: 'Diagnose DNS Resolution & TLS Certificate Failures',
      subject: 'it',
      subcategory: 'Networking & DNS',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['dns', 'tls', 'openssl', 'networking', 'troubleshooting'],
      summary: 'Systematically isolate whether a failing HTTPS endpoint is caused by DNS resolution, TCP routing, SNI mismatch, or an expired/incomplete TLS certificate chain.',
      prerequisites: ['Basic terminal access', 'Understanding of hostnames, IPs, and port 443'],
      learningOutcomes: [
        'Separate DNS failures from TCP and TLS handshake errors.',
        'Verify authoritative records and detect stale resolver caches.',
        'Inspect leaf certificate SANs, expiry dates, and intermediate chains.'
      ],
      humanGuide: {
        context: 'Users report "ERR_NAME_NOT_RESOLVED" or "NET::ERR_CERT_DATE_INVALID" for an internal or public site. Work strictly bottom-up through the network stack so you never waste time restarting the wrong service.',
        steps: [
          {
            id: 'dns-1',
            title: 'Confirm DNS resolution across resolvers',
            instruction: 'Query the hostname against both your local resolver and a public resolver (or internal authoritative server) to detect split-horizon or caching drift.',
            snippet: 'dig +short api.example.com A\ndig @1.1.1.1 +short api.example.com A',
            pitfall: 'Checking only in a browser hides negative caching and CNAME chain loops.',
            tip: 'Append +trace when delegation between registrar and authoritative nameservers looks stale.'
          },
          {
            id: 'dns-2',
            title: 'Verify TCP reachability on port 443',
            instruction: 'Confirm a SYN/SYN-ACK succeeds to the resolved IP before inspecting TLS. If it times out, the issue is firewall/routing/service bind rather than certificates.',
            snippet: 'nc -vz -w 5 api.example.com 443',
            pitfall: 'ICMP ping often fails behind cloud load balancers even when port 443 is healthy.',
            tip: 'Test the IP directly if DNS returns multiple A records behind round-robin.'
          },
          {
            id: 'dns-3',
            title: 'Inspect the TLS certificate, SANs, and chain with SNI',
            instruction: 'Pass -servername explicitly so virtual hosts return the right certificate, then check subjectAltName, validity dates, and verify return code.',
            snippet: 'openssl s_client -connect api.example.com:443 -servername api.example.com </dev/null 2>/dev/null | openssl x509 -noout -subject -dates -ext subjectAltName',
            pitfall: 'Omitting -servername causes servers with SNI to serve a default cert and create a false mismatch.',
            tip: 'Look for "Verify return code: 0 (ok)" in the full s_client output to confirm the intermediate chain is complete.'
          },
          {
            id: 'dns-4',
            title: 'Compare HTTP response headers with curl',
            instruction: 'Run a verbose curl HEAD request to verify end-to-end TLS negotiation, ALPN, and HTTP status code without downloading a large body.',
            snippet: 'curl -svI https://api.example.com',
            pitfall: 'Using curl -k masks the exact certificate error you are trying to diagnose.',
            tip: 'Record the resolved IP and expiry timestamp in the ticket before remediating.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Which OpenSSL flag ensures a multi-tenant HTTPS load balancer returns the certificate matching your hostname during a TLS handshake check?',
          options: [
            '-servername api.example.com',
            '-showcerts',
            '-verify_quiet',
            '-tls1_2'
          ],
          correctIndex: 0,
          hint: 'Think about the TLS extension that carries the target hostname during ClientHello.',
          explanation: 'Passing -servername enables Server Name Indication (SNI) in ClientHello so the server presents the certificate configured for that virtual host instead of its default fallback.'
        }
      },
      aiPlaybook: {
        role: 'Senior Network & SRE Diagnostic Agent',
        objective: 'Classify an HTTPS connectivity failure into one exact layer (DNS, TCP/Firewall, TLS/SNI, Certificate Chain/Expiry, or HTTP Application) with reproducible evidence.',
        inputs: [
          { name: 'hostname', type: 'string', required: true, description: 'FQDN failing to connect (without scheme or path).' },
          { name: 'port', type: 'integer', required: false, description: 'Target TCP port; defaults to 443.' },
          { name: 'errorMessage', type: 'string', required: false, description: 'Observed browser or client error string.' }
        ],
        outputs: [
          { name: 'failingLayer', type: 'string', description: 'One of DNS, TCP, TLS_SNI, TLS_CERT, HTTP, or HEALTHY.' },
          { name: 'evidence', type: 'array', description: 'Captured DNS records, TCP reachability, cert dates/SANs, and verify code.' },
          { name: 'remediation', type: 'string', description: 'Smallest safe fix matching the diagnosed layer.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Resolve A, AAAA, and CNAME records against default and authoritative resolvers.',
            toolHint: 'dig / nslookup / DNS-over-HTTPS',
            verification: 'At least one valid IP record returned without NXDOMAIN or SERVFAIL.',
            fallback: 'If resolvers disagree, report TTL drift and inspect SOA serial numbers.'
          },
          {
            step: 2,
            action: 'Open a TCP socket to each resolved IP on the target port with a 5s timeout.',
            toolHint: 'nc -vz -w 5 / socket connect',
            verification: 'TCP handshake succeeds (connected).',
            fallback: 'If refused or timed out, classify as TCP and list security group, ACL, or listener checks.'
          },
          {
            step: 3,
            action: 'Perform TLS handshake with explicit SNI and read leaf + intermediate certificates.',
            toolHint: 'openssl s_client -servername',
            verification: 'Verify return code is 0, current UTC time is within notBefore..notAfter, and hostname matches a SAN.',
            fallback: 'If code 20/21, report missing intermediate chain; if code 10, report expired cert.'
          },
          {
            step: 4,
            action: 'Execute an HTTP HEAD request without disabling TLS verification.',
            toolHint: 'curl -svI',
            verification: 'Valid HTTP status line returned.',
            fallback: 'If TLS succeeds and HTTP returns 5xx/4xx, hand off to application log triage.'
          }
        ],
        guardrails: [
          'Never recommend disabling TLS verification (-k / NODE_TLS_REJECT_UNAUTHORIZED=0) as a permanent fix.',
          'Sanitize internal IPs, bearer tokens, and private hostnames before sharing logs externally.',
          'Do not modify live DNS records without confirming TTL and rollback values.'
        ],
        antiPatterns: [
          'Restarting the web server before verifying DNS and TCP connectivity.',
          'Checking only CN (Common Name) instead of Subject Alternative Names (SANs).',
          'Treating a failed ICMP ping as proof that port 443 is down.'
        ],
        fewShotExample: {
          input: 'hostname="portal.example.org", errorMessage="unable to get local issuer certificate"',
          reasoning: 'DNS resolved to 203.0.113.10 and TCP 443 succeeded. s_client returned leaf cert valid for portal.example.org with verify return code 21 (unable to verify the first certificate), meaning the server omitted the intermediate CA.',
          output: 'failingLayer="TLS_CERT"; remediation="Configure the server/load balancer to serve the fullchain certificate bundle (leaf + intermediate CA) and reload gracefully."'
        },
        evaluationRubric: [
          'Tests DNS, TCP, TLS, and HTTP strictly in bottom-up order.',
          'Uses explicit SNI during TLS inspection.',
          'Distinguishes expiry, SAN mismatch, and missing intermediate chain errors.',
          'Provides non-destructive remediation without disabling certificate verification.'
        ]
      }
    },
    {
      id: 'it-linux-service-recovery',
      title: 'Troubleshoot a Failing Linux Systemd Service',
      subject: 'it',
      subcategory: 'Linux & Shell Ops',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['linux', 'systemd', 'journalctl', 'operations'],
      summary: 'Diagnose and safely recover a crashed or crash-looping systemd unit by inspecting status, journal logs, unit config, permissions, and port bindings.',
      prerequisites: ['SSH or local shell access', 'Familiarity with systemd units and exit codes'],
      learningOutcomes: [
        'Extract exact exit codes and startup failures from systemctl and journalctl.',
        'Validate systemd unit syntax and environment files before restarting.',
        'Verify clean recovery including active state, listening sockets, and health checks.'
      ],
      humanGuide: {
        context: 'A critical daemon (e.g., nginx, postgresql, or an internal worker) fails to stay running after a config change, upgrade, or reboot. Resist blindly running restart in a loop.',
        steps: [
          {
            id: 'lin-1',
            title: 'Capture current unit status and exit code',
            instruction: 'Read the unit state, Active/SubState, PID, and the last exit code or signal before touching anything.',
            snippet: 'systemctl status app.service --no-pager -l',
            pitfall: 'Running restart immediately clears the last failure context and can trigger StartLimitBurst lockouts.',
            tip: 'Exit code 127 means missing binary/path; 203/EXEC indicates permission or shebang issues; 137 hints at OOM kill.'
          },
          {
            id: 'lin-2',
            title: 'Read recent scoped logs in journald',
            instruction: 'Inspect logs strictly for that unit over the latest boot or failure window, looking for the first error rather than cascading retries.',
            snippet: 'journalctl -u app.service -b --since "15 minutes ago" --no-pager -n 100',
            pitfall: 'Reading only the final 5 lines misses the root exception printed earlier in startup.',
            tip: 'Check kernel logs (dmesg -T | grep -i oom) if the process vanished without an application error.'
          },
          {
            id: 'lin-3',
            title: 'Validate unit definition, overrides, and config syntax',
            instruction: 'Inspect effective unit properties including drop-in overrides, then run the daemon’s built-in config test if available.',
            snippet: 'systemd-analyze verify /etc/systemd/system/app.service\nsystemctl cat app.service',
            pitfall: 'Editing /lib/systemd/system files directly gets overwritten on package upgrades; use drop-ins instead.',
            tip: 'Confirm EnvironmentFile paths exist and are readable by the unit’s User= and Group=.'
          },
          {
            id: 'lin-4',
            title: 'Reload daemon if edited, restart once, and confirm health',
            instruction: 'After fixing the root cause, run daemon-reload if unit files changed, restart once, and verify the service stays active and responds on its socket/endpoint.',
            snippet: 'sudo systemctl daemon-reload && sudo systemctl restart app.service && systemctl is-active app.service',
            pitfall: 'Seeing "active (running)" for 1 second does not prove the service passed initialization.',
            tip: 'Re-check ss -tulpn and an application health endpoint 10–15 seconds later.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'A systemd unit fails with "status=203/EXEC". What is the most likely root cause?',
          options: [
            'The ExecStart binary is missing, not executable, or has an invalid shebang',
            'The server ran out of disk space in /var/log',
            'DNS failed to resolve the upstream database',
            'The kernel firewall dropped outbound port 443'
          ],
          correctIndex: 0,
          hint: 'systemd reserves exit codes 200–243 for its own setup/exec errors before the program runs.',
          explanation: 'Exit status 203/EXEC means systemd itself failed to execute the process specified in ExecStart — commonly a wrong path, missing +x permission, bad interpreter shebang, or SELinux/AppArmor block.'
        }
      },
      aiPlaybook: {
        role: 'Linux Systems Recovery Agent',
        objective: 'Identify the root cause of a systemd unit failure using read-only diagnostics first, propose the minimal reversible fix, and define a post-restart verification check.',
        inputs: [
          { name: 'unitName', type: 'string', required: true, description: 'Exact systemd unit name (e.g., app.service).' },
          { name: 'statusOutput', type: 'string', required: false, description: 'Output of systemctl status.' },
          { name: 'journalExcerpt', type: 'string', required: false, description: 'Recent journalctl lines for the unit.' }
        ],
        outputs: [
          { name: 'rootCauseCategory', type: 'string', description: 'CONFIG, EXEC_PERMISSION, PORT_CONFLICT, OOM, DEPENDENCY, DISK_FULL, or UNKNOWN.' },
          { name: 'diagnosticCommands', type: 'array', description: 'Ordered read-only commands needed if logs are incomplete.' },
          { name: 'recoveryPlan', type: 'array', description: 'Minimal fix, reload/restart step, and rollback step.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Parse unit ActiveState, SubState, MainPID, and Result/ExecMainStatus.',
            toolHint: 'systemctl show / status',
            verification: 'Failure code or signal is extracted cleanly.',
            fallback: 'Request systemctl show <unit> -p Result,ExecMainCode,ExecMainStatus.'
          },
          {
            step: 2,
            action: 'Scan journalctl from the first error line of the most recent start attempt.',
            toolHint: 'journalctl -u <unit> -n 100',
            verification: 'Root error message is distinguished from retry noise.',
            fallback: 'Check dmesg for OOM-killer and df -h for exhausted disk/inodes.'
          },
          {
            step: 3,
            action: 'Verify ExecStart path, permissions, config syntax, and conflicting listening ports.',
            toolHint: 'systemd-analyze verify / ss -tulpn',
            verification: 'Single concrete defect identified with file/line evidence.',
            fallback: 'Test launching config check command under the same User= account.'
          },
          {
            step: 4,
            action: 'Formulate a single reversible remediation and explicit health check.',
            toolHint: 'systemctl daemon-reload && restart',
            verification: 'Unit remains active >= 15s and passes listening socket/health check.',
            fallback: 'Restore previous unit drop-in or config backup and rerun daemon-reload.'
          }
        ],
        guardrails: [
          'Never run chmod 777 or switch a daemon to User=root to bypass permission errors.',
          'Always back up unit overrides or config files before editing.',
          'Do not delete journal logs or application data directories while diagnosing.'
        ],
        antiPatterns: [
          'Issuing repeated systemctl restart commands without inspecting logs.',
          'Editing vendor unit files under /lib/systemd/system instead of /etc drop-ins.',
          'Assuming Exit Code 0 from systemctl restart guarantees application readiness.'
        ],
        fewShotExample: {
          input: 'unitName="worker.service", status="failed (Result: exit-code) status=203/EXEC", ExecStart="/opt/worker/run.sh"',
          reasoning: 'Code 203/EXEC occurs before the script starts. Checking /opt/worker/run.sh reveals mode 0644 (not executable) or CRLF line endings breaking #!/usr/bin/env bash.',
          output: 'rootCauseCategory="EXEC_PERMISSION"; recoveryPlan=["Inspect ls -l /opt/worker/run.sh and file /opt/worker/run.sh", "chmod 0755 /opt/worker/run.sh (or fix shebang/LF endings)", "sudo systemctl reset-failed worker.service && sudo systemctl start worker.service", "Verify systemctl is-active worker.service and check journalctl"]'
        },
        evaluationRubric: [
          'Starts with read-only diagnostics before proposing state changes.',
          'Correctly interprets systemd exit codes (e.g., 203/EXEC, 137/OOM).',
          'Uses drop-in overrides and daemon-reload when modifying units.',
          'Includes concrete post-restart verification and rollback instructions.'
        ]
      }
    },
    {
      id: 'it-least-privilege-iam',
      title: 'Audit & Harden IAM Roles Using Least Privilege',
      subject: 'it',
      subcategory: 'Security & IAM',
      difficulty: 'Intermediate',
      estimatedMinutes: 25,
      tags: ['iam', 'security', 'least-privilege', 'cloud', 'audit'],
      summary: 'Shrink over-permissive wildcard IAM policies into scoped, auditable least-privilege policies without breaking legitimate workloads.',
      prerequisites: ['Basic familiarity with JSON IAM policy documents', 'Access to audit/access logs'],
      learningOutcomes: [
        'Spot high-risk wildcard actions, resources, and missing conditions.',
        'Derive exact required permissions from observed audit logs.',
        'Roll out tightened policies safely using staged validation and rollback.'
      ],
      humanGuide: {
        context: 'A legacy role grants Action: "*" or Resource: "*" to avoid setup friction. You need to tighten it safely without causing a production outage.',
        steps: [
          {
            id: 'iam-1',
            title: 'Inventory all attached policies and trust relationships',
            instruction: 'List inline policies, managed policies, permission boundaries, and who can assume the role (AssumeRolePolicyDocument).',
            snippet: 'High-risk patterns: "Action": "*", "Action": "iam:*", "Resource": "*" on data-plane or privilege-escalation APIs.',
            pitfall: 'Auditing only inline policies misses wide permissions inherited from group or managed attachments.',
            tip: 'Check for iam:PassRole, sts:AssumeRole, and kms:Decrypt paired with wildcard resources first.'
          },
          {
            id: 'iam-2',
            title: 'Extract actually used actions from audit logs',
            instruction: 'Pull at least 30–90 days of audit logs (CloudTrail, Entra sign-in/audit, or GCP Audit Logs) to capture infrequent jobs like monthly billing or backups.',
            snippet: 'Group events by: eventSource, eventName, targetResourceARN, sourceIP/VPC.',
            pitfall: 'Sampling only 24 hours misses weekly cron jobs and end-of-month reporting tasks.',
            tip: 'Interview the service owner about annual disaster-recovery or migration actions before removing them.'
          },
          {
            id: 'iam-3',
            title: 'Draft scoped statements with resource ARNs and conditions',
            instruction: 'Replace wildcards with explicit action lists, exact resource ARNs, and condition keys (e.g., MFA, VPC endpoint, region, or tag equality).',
            snippet: '{\n  "Effect": "Allow",\n  "Action": ["s3:GetObject", "s3:PutObject"],\n  "Resource": "arn:aws:s3:::prod-reports-bucket/exports/*"\n}',
            pitfall: 'Remember list/bucket-level actions (s3:ListBucket) target the bucket ARN, whereas object actions target bucket/*.' ,
            tip: 'Separate read-only and write/delete statements to make future reviews effortless.'
          },
          {
            id: 'iam-4',
            title: 'Stage in audit/shadow mode before enforcing',
            instruction: 'Test the drafted policy with a policy simulator and staging workload, monitor AccessDenied metrics for one full business cycle, and keep a versioned rollback ready.',
            snippet: 'Rollback rule: preserve previous policy version tag until 30 clean days with zero unexpected denials.',
            pitfall: 'Hard-swapping a production role during peak traffic without monitoring denies causes silent data loss.',
            tip: 'Document the owner, purpose, and review date in role tags.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Which IAM statement poses the highest privilege-escalation risk if attached to an application workload?',
          options: [
            '"Action": "iam:*", "Resource": "*"',
            '"Action": ["s3:GetObject"], "Resource": "arn:aws:s3:::app-assets/*"',
            '"Action": ["logs:PutLogEvents"], "Resource": "arn:aws:logs:us-west-2:123:log-group:/app:*"',
            '"Action": ["kms:DescribeKey"], "Resource": "arn:aws:kms:us-west-2:123:key/abc"'
          ],
          correctIndex: 0,
          hint: 'Look for permissions that allow creating new policies, users, or attaching Admin roles.',
          explanation: 'Granting iam:* on * allows the workload to attach AdministratorAccess to itself or create long-lived credentials, fully bypassing all other controls.'
        }
      },
      aiPlaybook: {
        role: 'Cloud Security & IAM Hardening Agent',
        objective: 'Transform an overly broad IAM policy and observed audit log into a least-privilege policy draft with explicit risk notes and a safe rollout plan.',
        inputs: [
          { name: 'currentPolicy', type: 'object', required: true, description: 'Existing JSON IAM policy document.' },
          { name: 'observedActions', type: 'array', required: true, description: 'Actions/resources recorded in audit logs.' },
          { name: 'knownScheduledJobs', type: 'array', required: false, description: 'Infrequent tasks not present in short log windows.' }
        ],
        outputs: [
          { name: 'riskFindings', type: 'array', description: 'Flagged wildcard or escalation permissions in currentPolicy.' },
          { name: 'hardenedPolicy', type: 'object', description: 'Scoped JSON policy separating read, write, and list statements.' },
          { name: 'rolloutPlan', type: 'array', description: 'Simulation, staged enforcement, monitoring, and rollback steps.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Enumerate all Allow statements containing *, iam:*, PassRole, or unscoped Decrypt.',
            toolHint: 'JSON AST policy analyzer',
            verification: 'Every wildcard action/resource is listed with severity.',
            fallback: 'Flag unknown custom actions for manual review rather than deleting silently.'
          },
          {
            step: 2,
            action: 'Intersect current permissions with observedActions and knownScheduledJobs.',
            toolHint: 'Log deduplication',
            verification: 'No unverified new permissions are introduced.',
            fallback: 'If log window < 30 days, mark output as draft requiring owner sign-off.'
          },
          {
            step: 3,
            action: 'Construct minimal statements scoped to exact ARNs and protective Condition blocks.',
            toolHint: 'Policy builder',
            verification: 'Bucket/collection ARNs match action level (object vs container).',
            fallback: 'Keep narrow prefix wildcards (e.g., bucket/app/*) only when keys are dynamic.'
          },
          {
            step: 4,
            action: 'Generate policy simulation cases for both allowed and denied actions.',
            toolHint: 'IAM Policy Simulator',
            verification: 'All expected actions pass; out-of-scope escalation actions are denied.',
            fallback: 'Retain previous version ID for instant rollback.'
          }
        ],
        guardrails: [
          'Never widen permissions beyond the original policy.',
          'Never automatically apply IAM changes to production without human approval.',
          'Always separate container-level (List) from item-level (Get/Put) resources.'
        ],
        antiPatterns: [
          'Keeping "Action": "s3:*" on "*" because object keys vary.',
          'Dropping rare monthly/quarterly permissions without asking the workload owner.',
          'Skipping trust-policy review when auditing a role.'
        ],
        fewShotExample: {
          input: 'currentPolicy Allows s3:* on *; logs show only s3:GetObject on arn:aws:s3:::invoice-pdf/2026/* and s3:ListBucket on invoice-pdf',
          reasoning: 'Write, delete, and cross-bucket access are unused. Separate ListBucket (bucket ARN) and GetObject (prefix ARN).',
          output: 'Statement 1: Allow s3:ListBucket on arn:aws:s3:::invoice-pdf with Condition StringLike s3:prefix="2026/*". Statement 2: Allow s3:GetObject on arn:aws:s3:::invoice-pdf/2026/*.'
        },
        evaluationRubric: [
          'Flags privilege-escalation and wildcard risks accurately.',
          'Never grants permissions absent from currentPolicy.',
          'Matches action scope to correct resource ARN granularity.',
          'Includes staged verification and rollback steps.'
        ]
      }
    },
    {
      id: 'it-incident-postmortem',
      title: 'Run a Structured Production Incident Triage & Postmortem',
      subject: 'it',
      subcategory: 'Cloud & Incident Triage',
      difficulty: 'Advanced',
      estimatedMinutes: 25,
      tags: ['incident-response', 'sre', 'postmortem', 'reliability'],
      summary: 'Coordinate an active outage with clear roles, stabilize customer impact before deep debugging, and produce a blameless postmortem with concrete action items.',
      prerequisites: ['Basic understanding of SLIs/SLOs and alerting', 'Experience reading service dashboards'],
      learningOutcomes: [
        'Establish Incident Commander, Comms Lead, and Operations roles cleanly.',
        'Prioritize mitigation and rollback over premature root-cause speculation.',
        'Write a blameless timeline and measurable preventive action items.'
      ],
      humanGuide: {
        context: 'Checkout latency jumped 10x and error rates crossed 5%. You need to stop the bleeding fast, communicate accurately, and turn the event into durable reliability improvements.',
        steps: [
          {
            id: 'inc-1',
            title: 'Declare severity and assign single-threaded roles',
            instruction: 'Open a dedicated incident channel, assign Incident Commander (IC), Comms Lead, and Ops Lead so one person coordinates while another investigates.',
            snippet: 'SEV-1: Total/major user outage | SEV-2: Degraded core path | SEV-3: Minor/partial impact',
            pitfall: 'Letting the most senior engineer both debug and write executive updates guarantees dropped balls.',
            tip: 'Post the severity, customer impact summary, and next update time in the first 5 minutes.'
          },
          {
            id: 'inc-2',
            title: 'Mitigate impact before proving deep root cause',
            instruction: 'Check the most recent deploy, feature flag, config push, or dependency spike. Roll back, fail over, or shed load to restore SLOs first.',
            snippet: 'Mitigation order: 1) Revert recent change 2) Toggle kill-switch 3) Scale/fail over 4) Deep trace',
            pitfall: 'Debugging a subtle memory leak for 45 minutes while a 2-minute rollback is available.',
            tip: 'Record exact UTC timestamps for every mitigation command so the timeline stays trustworthy.'
          },
          {
            id: 'inc-3',
            title: 'Confirm recovery and communicate resolution',
            instruction: 'Wait until error rate, latency, and queue depth stay normal for at least 15 minutes before declaring all-clear.',
            snippet: 'Status update template: Impact | Current Status | Next Update (UTC) | Mitigation Taken',
            pitfall: 'Closing the incident right after a restart while retry queues are still draining.',
            tip: 'Thank responders and explicitly transition to postmortem scheduling.'
          },
          {
            id: 'inc-4',
            title: 'Author a blameless postmortem with owned actions',
            instruction: 'Document the UTC timeline, detection gap, contributing system factors (not human blame), and prioritized action items with owners and due dates.',
            snippet: 'Action quality test: "Add canary error-rate auto-rollback > 1% for 2m" beats "Be more careful deploying."',
            pitfall: 'Writing "human error" as the root cause stops you from fixing the unsafe system design.',
            tip: 'Attach exact links to dashboards, alerts, and the rollback PR.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Which postmortem action item is the strongest systemic fix after a bad config push took down production?',
          options: [
            'Add automated schema validation and canary auto-rollback to the deploy pipeline',
            'Remind engineers to double-check YAML files before merging',
            'Require every deploy to wait for a Friday manual review meeting',
            'Silence the alert temporarily so on-call is less stressed'
          ],
          correctIndex: 0,
          hint: 'Good action items change the system so the failure mode is prevented or caught automatically.',
          explanation: 'Automated validation plus canary auto-rollback eliminates the failure class mechanically without relying on human perfection or slowing safe delivery.'
        }
      },
      aiPlaybook: {
        role: 'Incident Commander & Postmortem Synthesis Agent',
        objective: 'Turn raw incident chat logs, alerts, and timestamps into an accurate UTC timeline, concise stakeholder update, and blameless postmortem with testable action items.',
        inputs: [
          { name: 'events', type: 'array', required: true, description: 'Chronological list of alert/chat/deploy events with timestamps.' },
          { name: 'customerImpact', type: 'string', required: true, description: 'Observed user-facing symptoms and affected scope.' },
          { name: 'mitigation', type: 'string', required: true, description: 'Action that restored normal service.' }
        ],
        outputs: [
          { name: 'timelineUtc', type: 'array', description: 'Normalized UTC chronology highlighting detect, mitigate, and resolve milestones.' },
          { name: 'contributingFactors', type: 'array', description: 'Systemic technical and process factors free of individual blame.' },
          { name: 'actionItems', type: 'array', description: 'Specific, measurable tasks categorized as Prevent, Detect, or Mitigate.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Normalize all event timestamps to UTC and sort chronologically.',
            toolHint: 'ISO-8601 timestamp parser',
            verification: 'No missing or ambiguous timezone offsets remain.',
            fallback: 'Flag entries with missing timezone as [TZ_UNVERIFIED].'
          },
          {
            step: 2,
            action: 'Calculate MTTD (time to detect), MTTM (time to mitigate), and total impact duration.',
            toolHint: 'Timestamp delta math',
            verification: 'impactStart <= detectedAt <= mitigatedAt <= resolvedAt.',
            fallback: 'Mark unknown milestones explicitly instead of guessing.'
          },
          {
            step: 3,
            action: 'Identify contributing technical factors without naming or blaming individuals.',
            toolHint: '5-Whys systemic analysis',
            verification: 'Zero blame-focused phrases ("engineer forgot", "careless").',
            fallback: 'Reframe human actions into missing guardrails, alerts, or tooling gaps.'
          },
          {
            step: 4,
            action: 'Draft Prevent/Detect/Mitigate action items with suggested owner role and success metric.',
            toolHint: 'Action matrix generator',
            verification: 'Each item is concrete, verifiable, and linked to a contributing factor.',
            fallback: 'Mark unassigned items as owner: TBD for postmortem review.'
          }
        ],
        guardrails: [
          'Keep postmortems strictly blameless; focus on system design and feedback loops.',
          'Never fabricate timestamps, metrics, or customer counts missing from source logs.',
          'Redact customer PII, secrets, and raw stack credentials before publishing.'
        ],
        antiPatterns: [
          'Concluding with "human error" as the final root cause.',
          'Producing vague actions like "improve testing" without scope or acceptance criteria.',
          'Mixing local timezones in the same timeline.'
        ],
        fewShotExample: {
          input: '14:02Z bad flag pushed; 14:05Z 5xx alert fired; 14:11Z flag reverted; 14:26Z SLO normal.',
          reasoning: 'MTTD = 3m, MTTM = 9m, total recovery = 24m. Root system gap: flag change bypassed staged rollout.',
          output: 'Contributing factor: feature flags lacked percentage ramp and auto-abort on 5xx spike. Action [Prevent]: enforce 5%->25%->100% staged rollout for critical flags.'
        },
        evaluationRubric: [
          'All timestamps normalized to UTC with accurate deltas.',
          'Timeline separates detection, mitigation, and resolution clearly.',
          'Zero blaming language in contributing factors.',
          'Action items are concrete, categorized, and traceable to factors.'
        ]
      }
    },

    /* ======================================================================
       PROGRAMMING (4 Lessons)
       ====================================================================== */
    {
      id: 'prog-binary-search-invariants',
      title: 'Implement Bug-Free Binary Search with Loop Invariants',
      subject: 'programming',
      subcategory: 'Algorithms & Data Structures',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['algorithms', 'binary-search', 'invariants', 'complexity'],
      summary: 'Eliminate off-by-one and infinite-loop bugs permanently by defining an explicit interval convention and loop invariant before writing binary search.',
      prerequisites: ['Loops and array indexing', 'Big-O notation basics'],
      learningOutcomes: [
        'Choose and maintain a single closed [lo, hi] or half-open [lo, hi) invariant.',
        'Compute overflow-safe midpoints in all languages.',
        'Verify termination and boundary behavior on 0-, 1-, and 2-element arrays.'
      ],
      humanGuide: {
        context: 'Binary search is deceptively easy to break with `<` vs `<=`, `hi = mid` vs `hi = mid - 1`, or infinite loops on 2-element slices. A clear invariant removes all guesswork.',
        steps: [
          {
            id: 'bs-1',
            title: 'Commit to one interval convention',
            instruction: 'Use closed [lo, hi] when searching for an exact match: both lo and hi are valid candidate indices, and the loop runs while lo <= hi.',
            snippet: 'let lo = 0, hi = nums.length - 1; // candidate space is inclusive [lo, hi]',
            pitfall: 'Mixing half-open initialization (hi = nums.length) with closed updates (hi = mid - 1) skips valid elements.',
            tip: 'For "first element matching predicate", prefer half-open [lo, hi) with while (lo < hi) and hi = mid.'
          },
          {
            id: 'bs-2',
            title: 'Compute an overflow-safe midpoint',
            instruction: 'Always compute the offset from lo so typed 32-bit integers never overflow when lo and hi are large.',
            snippet: 'const mid = lo + Math.floor((hi - lo) / 2);',
            pitfall: '(lo + hi) / 2 overflows signed 32-bit ints when lo + hi > 2^31 - 1.',
            tip: 'In JavaScript use Math.floor; in Python use //; in C/Rust/Go integer division truncates toward zero.'
          },
          {
            id: 'bs-3',
            title: 'Shrink the search space strictly on every branch',
            instruction: 'Because mid has already been inspected, exclude mid from the next interval using mid + 1 or mid - 1 so termination is guaranteed.',
            snippet: 'while (lo <= hi) {\n  const mid = lo + Math.floor((hi - lo) / 2);\n  if (nums[mid] === target) return mid;\n  if (nums[mid] < target) lo = mid + 1;\n  else hi = mid - 1;\n}\nreturn -1;',
            pitfall: 'Setting lo = mid when lo + 1 === hi loops forever when floor rounding chooses mid === lo.',
            tip: 'State the invariant in a comment: "If target exists, it is always within [lo, hi]."'
          },
          {
            id: 'bs-4',
            title: 'Trace edge cases mechanically',
            instruction: 'Dry-run empty [], single match [7], single miss [7], target before index 0, target after last index, and even-length arrays.',
            snippet: 'Test matrix: [] -> -1 | [7],7 -> 0 | [7],8 -> -1 | [1,3],1 -> 0 | [1,3],3 -> 1',
            pitfall: 'Testing only odd-length arrays misses midpoint-bias bugs.',
            tip: 'Verify sortedness precondition or document it clearly in the function contract.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'With an inclusive interval [lo, hi] and loop condition `while (lo <= hi)`, what must happen when `nums[mid] > target`?',
          options: [
            'hi = mid - 1',
            'hi = mid',
            'lo = mid + 1',
            'return -1 immediately'
          ],
          correctIndex: 0,
          hint: 'mid itself was checked and is too large; the inclusive upper bound must exclude mid.',
          explanation: 'In inclusive [lo, hi], setting hi = mid - 1 keeps the invariant true and strictly shrinks the interval, guaranteeing termination in O(log n) steps.'
        }
      },
      aiPlaybook: {
        role: 'Algorithms Verification & Implementation Agent',
        objective: 'Generate or review a binary search function guaranteed free of off-by-one, overflow, and non-termination bugs using a formally stated loop invariant.',
        inputs: [
          { name: 'problemType', type: 'string', required: true, description: 'exact_match, lower_bound, upper_bound, or predicate_search.' },
          { name: 'language', type: 'string', required: false, description: 'Target programming language (default: JavaScript).' }
        ],
        outputs: [
          { name: 'invariant', type: 'string', description: 'Exact mathematical invariant holding before and after every iteration.' },
          { name: 'code', type: 'string', description: 'Overflow-safe binary search implementation.' },
          { name: 'edgeCaseTests', type: 'array', description: 'Unit tests covering empty, length 1, length 2, duplicates, and extremes.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Select closed [lo, hi] for exact match or half-open [lo, hi) for boundary/predicate search.',
            toolHint: 'Invariant selection',
            verification: 'Loop condition matches interval endpoints (<= for closed, < for half-open).',
            fallback: 'Never mix endpoint conventions.'
          },
          {
            step: 2,
            action: 'Write overflow-safe midpoint calculation appropriate to the target language.',
            toolHint: 'lo + ((hi - lo) >> 1) or floor division',
            verification: 'mid always satisfies lo <= mid <= hi (or < hi for half-open).',
            fallback: 'Document integer-overflow safety explicitly.'
          },
          {
            step: 3,
            action: 'Prove interval width strictly decreases on every branch.',
            toolHint: 'Variant check: (hi - lo) decreases',
            verification: 'No branch can leave (lo, hi) unchanged when loop condition is true.',
            fallback: 'Adjust rounding direction or update expression immediately.'
          },
          {
            step: 4,
            action: 'Emit boundary test cases including empty, 1-element, 2-element, duplicates, and out-of-range targets.',
            toolHint: 'Unit test generator',
            verification: 'All boundary cases match expected index or insertion point.',
            fallback: 'Cross-check against a linear-scan reference oracle for small arrays.'
          }
        ],
        guardrails: [
          'Explicitly state the sortedness or monotonicity precondition.',
          'Never skip duplicate-handling requirements if the prompt asks for first/last occurrence.',
          'Verify O(log n) time and O(1) extra space.'
        ],
        antiPatterns: [
          'Using (lo + hi) / 2 in fixed-width integer languages.',
          'Leaving hi = mid with while (lo <= hi) — causes infinite loop when lo === hi.',
          'Calling binary search on unsorted data without sorting or warning.'
        ],
        fewShotExample: {
          input: 'problemType="lower_bound", language="JavaScript"',
          reasoning: 'Half-open [lo, hi) finds the first index with nums[i] >= target. If nums[mid] < target, mid cannot be the answer so lo = mid + 1; else hi = mid keeps mid as a candidate.',
          output: 'let lo = 0, hi = nums.length; while (lo < hi) { const mid = lo + Math.floor((hi - lo) / 2); if (nums[mid] < target) lo = mid + 1; else hi = mid; } return lo;'
        },
        evaluationRubric: [
          'Loop invariant is explicitly stated and consistent with init/condition/updates.',
          'Midpoint formula prevents integer overflow.',
          'Termination is mathematically guaranteed on all sizes.',
          'Edge-case tests include empty, 1-, 2-element, and duplicate inputs.'
        ]
      }
    },
    {
      id: 'prog-git-bisect-regression',
      title: 'Isolate a Production Regression with git bisect',
      subject: 'programming',
      subcategory: 'Git & Refactoring',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['git', 'bisect', 'debugging', 'regression'],
      summary: 'Locate the exact commit that introduced a bug across hundreds of commits in O(log n) steps using manual or fully automated `git bisect run`.',
      prerequisites: ['Basic Git commits and checkout', 'A reproducible test command for the bug'],
      learningOutcomes: [
        'Bracket a regression between a known-good and known-bad commit.',
        'Automate root-commit discovery with proper exit codes.',
        'Handle untestable intermediate commits cleanly with `git bisect skip` and clean up afterwards.'
      ],
      humanGuide: {
        context: 'Something worked in last month’s release but fails on main after 250 commits. Linearly inspecting commits wastes hours; binary search over history finds the culprit in 8 checks.',
        steps: [
          {
            id: 'git-1',
            title: 'Start bisect and mark bad & good commits',
            instruction: 'Confirm the bug reproduces on HEAD (bad) and does not reproduce on an older tag/commit (good), then initialize bisect.',
            snippet: 'git bisect start\ngit bisect bad HEAD\ngit bisect good v2.4.0',
            pitfall: 'Guessing a "good" commit without confirming it passes sends bisect into the wrong half of history.',
            tip: 'Git immediately tells you roughly how many steps remain (log2 of commit count).'
          },
          {
            id: 'git-2',
            title: 'Automate testing with exit codes (optional & fast)',
            instruction: 'Pass a deterministic script or test command to `git bisect run`. Exit 0 means good, 1–127 (except 125) means bad, and 125 means skip (unbuildable).',
            snippet: 'git bisect run node --test test/regression.test.js',
            pitfall: 'If the test script modifies tracked files, subsequent bisect checkouts will fail.',
            tip: 'Use exit code 125 inside wrapper scripts whenever a build fails for an unrelated reason.'
          },
          {
            id: 'git-3',
            title: 'Handle skipped/ambiguous commits safely',
            instruction: 'If a checked-out commit won’t compile for unrelated reasons, run `git bisect skip` so Git tests a neighbor instead of mislabeling it bad.',
            snippet: 'git bisect skip\ngit bisect log   # inspect every decision made',
            pitfall: 'Labeling a broken build as "bad" blames the wrong commit for your runtime regression.',
            tip: 'Keep the regression test narrow so it isolates the exact behavior change.'
          },
          {
            id: 'git-4',
            title: 'Inspect the culprit commit and always reset',
            instruction: 'Read the identified commit diff carefully to decide between revert or forward-fix, then exit detached HEAD with `git bisect reset`.',
            snippet: 'git show <culprit-sha>\ngit bisect reset',
            pitfall: 'Forgetting `git bisect reset` leaves your repo stuck in detached HEAD mode.',
            tip: 'Commit the regression test alongside your fix so the bug can never return silently.'
          }
        ],
        practice: {
          type: 'input',
          prompt: 'During `git bisect run`, which special numeric exit code tells Git to skip an untestable commit (e.g., unrelated build failure)?',
          acceptedPatterns: ['^125$'],
          numericAnswer: 125,
          tolerance: 0,
          hint: 'It is a 3-digit exit code between 120 and 127 reserved by git bisect.',
          explanation: 'Exit code 125 instructs `git bisect run` to skip the current commit without marking it good or bad. Exit 0 = good, 1–124 and 126–127 = bad.'
        }
      },
      aiPlaybook: {
        role: 'Git Forensics & Regression Isolation Agent',
        objective: 'Find the first bad commit introducing a reproducible regression in O(log n) steps while protecting the working tree and returning a minimal root-cause summary.',
        inputs: [
          { name: 'badRef', type: 'string', required: true, description: 'Commit/tag/branch where the regression reproduces.' },
          { name: 'goodRef', type: 'string', required: true, description: 'Older commit/tag where behavior is verified good.' },
          { name: 'testCommand', type: 'string', required: true, description: 'Deterministic command exiting 0 on pass and non-zero on regression.' }
        ],
        outputs: [
          { name: 'culpritCommit', type: 'string', description: 'SHA and summary of first bad commit.' },
          { name: 'diffSummary', type: 'string', description: 'Explanation of how the diff triggered the regression.' },
          { name: 'nextStep', type: 'string', description: 'Revert vs forward-fix recommendation plus regression test.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Verify clean working tree (`git status`) and validate badRef fails while goodRef passes.',
            toolHint: 'git status / test runner',
            verification: 'Both endpoints behave as declared.',
            fallback: 'Stash or abort if uncommitted changes exist; widen goodRef if it also fails.'
          },
          {
            step: 2,
            action: 'Run `git bisect start <badRef> <goodRef>` followed by `git bisect run <testCommand>`.',
            toolHint: 'git bisect',
            verification: 'Git outputs "<sha> is the first bad commit".',
            fallback: 'Wrap testCommand to return 125 when compilation fails due to unrelated issues.'
          },
          {
            step: 3,
            action: 'Capture `git show --stat <sha>` and analyze the relevant hunk.',
            toolHint: 'git show',
            verification: 'Causal link between changed line and failing assertion is clear.',
            fallback: 'If commits were skipped, list the suspect commit range instead of claiming certainty.'
          },
          {
            step: 4,
            action: 'Run `git bisect reset` in a finally block to restore original HEAD.',
            toolHint: 'git bisect reset',
            verification: 'git status shows original branch, not detached bisect HEAD.',
            fallback: 'Warn user immediately if reset fails.'
          }
        ],
        guardrails: [
          'Never force-push or rewrite shared history during bisect.',
          'Always guarantee `git bisect reset` runs after completion or error.',
          'Verify the test script does not leave untracked/modified files behind.'
        ],
        antiPatterns: [
          'Using an exit-1 build error as "bad" instead of exit code 125.',
          'Running bisect on a dirty working tree.',
          'Assuming the commit that "looks suspicious" is the culprit without bisect evidence.'
        ],
        fewShotExample: {
          input: 'badRef="main", goodRef="v1.9.0", testCommand="node --test test/date-format.test.js"',
          reasoning: '128 commits between v1.9.0 and main take at most 7 steps. Bisect exits with commit a4f91b2 as first bad commit, where timezone parsing switched from UTC to local.',
          output: 'culpritCommit="a4f91b2"; nextStep="Forward-fix UTC suffix parsing, keep date-format.test.js, and verify git bisect reset returned to main."'
        },
        evaluationRubric: [
          'Checks clean working tree and both endpoints first.',
          'Uses exit code 125 for untestable commits.',
          'Inspects culprit diff and explains causal link.',
          'Always cleans up with git bisect reset.'
        ]
      }
    },
    {
      id: 'prog-idempotent-rest-api',
      title: 'Design & Validate an Idempotent REST API Endpoint',
      subject: 'programming',
      subcategory: 'APIs & Architecture',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['api', 'rest', 'idempotency', 'distributed-systems'],
      summary: 'Prevent duplicate charges, double-created records, and retry storms by implementing Idempotency-Key handling, payload fingerprinting, and atomic storage.',
      prerequisites: ['HTTP methods and status codes', 'Basic database transaction concepts'],
      learningOutcomes: [
        'Choose proper HTTP semantics and conflict codes for duplicate requests.',
        'Store idempotency records atomically alongside business state.',
        'Reject key reuse when the request body fingerprint differs.'
      ],
      humanGuide: {
        context: 'Networks drop responses after your server already processed a `POST /payments` or `POST /orders` request. Clients retry — and without idempotency, users get billed twice.',
        steps: [
          {
            id: 'api-1',
            title: 'Define the idempotency scope and key header',
            instruction: 'Accept an `Idempotency-Key` header (client-generated UUID/ULID) scoped per authenticated account + endpoint so two tenants can never collide.',
            snippet: 'Key tuple: (tenantId, method, path, idempotencyKey)',
            pitfall: 'Scoping keys globally allows one user to accidentally probe or collide with another user’s key.',
            tip: 'Enforce a max key length (e.g., 128 chars) and safe charset.'
          },
          {
            id: 'api-2',
            title: 'Hash the canonical request payload',
            instruction: 'Compute a SHA-256 fingerprint of the request body so reusing the same key with a different amount or target fails loudly instead of silently returning stale data.',
            snippet: 'if (existing.requestHash !== requestHash) return res.status(422).json({ error: "IDEMPOTENCY_KEY_REUSED" });',
            pitfall: 'Returning the old 201 response when the caller changed the payment amount from $10 to $100 hides a critical client bug.',
            tip: 'Normalize JSON key order or compare canonical serialized fields.'
          },
          {
            id: 'api-3',
            title: 'Claim the key atomically before side effects',
            instruction: 'Insert an `in_progress` row inside a unique-constraint transaction (or atomic lock) before charging a card or inserting records.',
            snippet: 'UNIQUE(tenant_id, endpoint, idempotency_key) -> concurrent duplicate gets 409 Conflict (Retry-After)',
            pitfall: 'Check-then-insert outside a unique constraint still races when two retries arrive 2 ms apart.',
            tip: 'Store the final status code and serialized response body so replays match byte-for-byte.'
          },
          {
            id: 'api-4',
            title: 'Set TTL expiration and test concurrent retries',
            instruction: 'Expire completed keys after a sensible window (e.g., 24–72 hours) and write automated tests for: normal create, identical replay, payload mismatch, and parallel requests.',
            snippet: 'Verify: 2 parallel POSTs with same key -> exactly 1 side effect executed.',
            pitfall: 'Forgetting to clean up crashed `in_progress` locks permanently blocks retries.',
            tip: 'Include a lease timestamp on `in_progress` records for crash recovery.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'A client retries POST /orders using an existing Idempotency-Key, but changes the JSON body from quantity=1 to quantity=5. What should the API return?',
          options: [
            '422 Unprocessable Entity (or 409 Conflict) rejecting key reuse with a different payload',
            '200 OK silently returning the quantity=1 order',
            '201 Created creating a second order with quantity=5',
            '500 Internal Server Error without details'
          ],
          correctIndex: 0,
          hint: 'Comparing a SHA-256 hash of the request payload catches accidental key reuse.',
          explanation: 'An Idempotency-Key must represent one immutable intent. Reusing the key with a different request hash must fail loudly (422 or 409) instead of silently replaying or duplicating.'
        }
      },
      aiPlaybook: {
        role: 'Backend API Reliability Architect',
        objective: 'Design or audit a state-mutating HTTP endpoint so client retries and concurrent duplicate submissions produce at most one side effect.',
        inputs: [
          { name: 'endpoint', type: 'string', required: true, description: 'HTTP method and route (e.g., POST /v1/payments).' },
          { name: 'storageEngine', type: 'string', required: false, description: 'Database or store (e.g., Postgres, Redis, IndexedDB).' },
          { name: 'ttlHours', type: 'integer', required: false, description: 'Key retention period (default: 24).' }
        ],
        outputs: [
          { name: 'schema', type: 'object', description: 'Unique key scope, requestHash, status, response snapshot, and expiry columns.' },
          { name: 'stateMachine', type: 'array', description: 'Transitions for NEW, IN_PROGRESS, SUCCEEDED, FAILED, and MISMATCH.' },
          { name: 'testMatrix', type: 'array', description: 'Required sequential, mismatch, and concurrency test cases.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Scope idempotency key by (tenantId, method, route, idempotencyKey).',
            toolHint: 'Unique constraint design',
            verification: 'Cross-tenant collisions are impossible.',
            fallback: 'Reject overly long or malformed keys with 400.'
          },
          {
            step: 2,
            action: 'Compute SHA-256 requestHash from canonical request payload.',
            toolHint: 'SHA-256 digest',
            verification: 'Same key + different payload returns 422/409.',
            fallback: 'Document canonicalization rules for JSON bodies.'
          },
          {
            step: 3,
            action: 'Acquire unique lock row atomically before invoking external side effects.',
            toolHint: 'INSERT ... ON CONFLICT / transaction',
            verification: 'Concurrent identical requests cannot both enter side-effect execution.',
            fallback: 'Return 409 Conflict with Retry-After while state is IN_PROGRESS.'
          },
          {
            step: 4,
            action: 'Persist final response status/body on completion and replay with header Idempotent-Replayed: true.',
            toolHint: 'Response snapshot',
            verification: 'Replayed requests match original status and body exactly.',
            fallback: 'Allow retry on transient 5xx failures depending on whether side effect ran.'
          }
        ],
        guardrails: [
          'Never store raw secrets or full payment card numbers in cached idempotency responses.',
          'Always distinguish transient retryable errors from deterministic 4xx validation errors.',
          'Include TTL cleanup and stale IN_PROGRESS lease recovery.'
        ],
        antiPatterns: [
          'Doing non-atomic SELECT then INSERT without a unique constraint.',
          'Ignoring request body differences when a key already exists.',
          'Using a non-scoped global key namespace.'
        ],
        fewShotExample: {
          input: 'endpoint="POST /v1/invoices", storageEngine="PostgreSQL"',
          reasoning: 'Require Idempotency-Key header; store UNIQUE(account_id, key) with request_hash, status, response_code, response_body, expires_at.',
          output: 'New -> insert IN_PROGRESS & execute; Same hash + COMPLETED -> return stored response + Idempotent-Replayed: true; Same hash + IN_PROGRESS -> 409 Retry-After; Different hash -> 422.'
        },
        evaluationRubric: [
          'Keys are scoped per tenant and endpoint.',
          'Payload fingerprint prevents silent key reuse.',
          'Atomic uniqueness constraint prevents race conditions.',
          'Test matrix covers concurrency, replay, mismatch, and expiry.'
        ]
      }
    },
    {
      id: 'prog-async-race-debugging',
      title: 'Eliminate Async Race Conditions & Stale State Bugs',
      subject: 'programming',
      subcategory: 'Debugging & Testing',
      difficulty: 'Advanced',
      estimatedMinutes: 20,
      tags: ['async', 'concurrency', 'race-conditions', 'abortcontroller'],
      summary: 'Prevent out-of-order network responses from overwriting fresh UI or application state using AbortController, request sequence IDs, and deterministic tests.',
      prerequisites: ['Promises / async-await', 'Event-driven UI or backend flows'],
      learningOutcomes: [
        'Reproduce out-of-order response races deterministically with deferred promises.',
        'Cancel obsolete requests with AbortController and guard commits with sequence tokens.',
        'Ensure error handlers ignore aborted/superseded requests cleanly.'
      ],
      humanGuide: {
        context: 'A user types "a", then "abc". Request 1 ("a") takes 800 ms; Request 2 ("abc") returns in 120 ms. When Request 1 resolves last, stale results overwrite the current view.',
        steps: [
          {
            id: 'race-1',
            title: 'Identify the check-await-write window',
            instruction: 'Highlight every `await` between reading current input/state and writing the async result back. Assume anything can change during that `await`.',
            snippet: 'const query = input.value;\nconst data = await fetchResults(query); // <-- world changes here!\nrender(data); // <-- stale overwrite!',
            pitfall: 'Debouncing reduces request frequency but does NOT eliminate out-of-order response races.',
            tip: 'Treat every async boundary as a concurrency seam.'
          },
          {
            id: 'race-2',
            title: 'Combine AbortController with a monotonic request ID',
            instruction: 'Abort the prior in-flight controller to save bandwidth AND increment a local sequence counter so even non-abortable promises cannot commit stale data.',
            snippet: 'let activeCtrl = null, seq = 0;\nasync function search(q) {\n  if (activeCtrl) activeCtrl.abort();\n  const ctrl = new AbortController(); activeCtrl = ctrl;\n  const id = ++seq;\n  const res = await fetch(url(q), { signal: ctrl.signal });\n  if (id !== seq) return; // superseded\n  render(await res.json());\n}',
            pitfall: 'AbortError rejects the promise — if you do not check `err.name === "AbortError"`, you flash a fake error banner.',
            tip: 'Re-check `id === seq` after `await res.json()` as well, not just after `fetch()`.'
          },
          {
            id: 'race-3',
            title: 'Handle loading spinners only for the active request',
            instruction: 'Clear the loading indicator in `finally` only when `id === seq`; otherwise the older aborted request hides the spinner while the new request is still running.',
            snippet: 'finally { if (id === seq) setLoading(false); }',
            pitfall: 'Unconditional `setLoading(false)` in finally causes UI flicker.',
            tip: 'Cleanup controllers on unmount/close events.'
          },
          {
            id: 'race-4',
            title: 'Write a deterministic out-of-order test',
            instruction: 'Use manually controlled deferred promises (resolve B before A) instead of flaky `setTimeout` delays to prove stale responses are dropped.',
            snippet: 'start("a"); start("ab"); resolve("ab"); assert(view === "ab"); resolve("a"); assert(view === "ab");',
            pitfall: 'Tests that rely on real network timing pass locally and flake in CI.',
            tip: 'Also verify AbortError does not increment error counters or trigger alerts.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Why is combining a monotonic sequence ID (`id === seq`) with `AbortController` safer than using `AbortController` alone?',
          options: [
            'Some promises or response.json() parsing may still resolve after abort is called, so the ID check guarantees stale state is never committed',
            'AbortController only works for synchronous loops',
            'Sequence IDs encrypt network traffic automatically',
            'AbortController increases memory usage unless paired with an integer'
          ],
          correctIndex: 0,
          hint: 'Think about what happens if a response arrived right before abort() or inside a non-fetch promise.',
          explanation: 'AbortController saves bandwidth and cancels fetch when possible, while `if (id !== seq) return;` is a strict logical fence ensuring no superseded promise can ever overwrite newer state or clear the active spinner.'
        }
      },
      aiPlaybook: {
        role: 'Concurrency & Async Safety Agent',
        objective: 'Detect check-await-write races in async code and refactor them using cancellation plus sequence fencing with deterministic tests.',
        inputs: [
          { name: 'sourceCode', type: 'string', required: true, description: 'Async function or component code to audit.' },
          { name: 'sharedState', type: 'string', required: false, description: 'Target state variable or DOM region mutated after await.' }
        ],
        outputs: [
          { name: 'raceWindows', type: 'array', description: 'Identified await points where state can become stale.' },
          { name: 'patchedCode', type: 'string', description: 'Refactored code with AbortController, sequence guard, and safe finally.' },
          { name: 'deferredTest', type: 'string', description: 'Zero-flakiness deferred-promise test proving out-of-order safety.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Trace every state read before an await and state write after an await.',
            toolHint: 'Async dataflow audit',
            verification: 'All unguarded writes after await are flagged.',
            fallback: 'Flag nested awaits (fetch + res.json) individually.'
          },
          {
            step: 2,
            action: 'Introduce AbortController for cancellable I/O and monotonic seq ID for all async paths.',
            toolHint: 'Abort + fence pattern',
            verification: 'Guard runs after the final await before every mutation.',
            fallback: 'Guard loading/error flags with `if (id === seq)` too.'
          },
          {
            step: 3,
            action: 'Filter out expected AbortError rejections without suppressing real failures.',
            toolHint: 'catch (err) check',
            verification: 'Only genuine active-request errors surface to users.',
            fallback: 'Check both err.name === "AbortError" and ctrl.signal.aborted.'
          },
          {
            step: 4,
            action: 'Write a deterministic test resolving request 2 before request 1.',
            toolHint: 'Deferred promise helper',
            verification: 'Final state matches request 2; no false error or premature loading=false.',
            fallback: 'Test error-after-supersede path as well.'
          }
        ],
        guardrails: [
          'Do not rely on debounce alone as a correctness fix for race conditions.',
          'Do not swallow non-AbortError exceptions silently.',
          'Never use arbitrary sleep/setTimeout calls in unit tests for concurrency.'
        ],
        antiPatterns: [
          'Clearing loading state unconditionally in finally.',
          'Checking the stale guard only before res.json() instead of after.',
          'Forgetting to abort/clean up on unmount.'
        ],
        fewShotExample: {
          input: 'async function loadProfile(id) { setLoading(true); const p = await getProfile(id); setProfile(p); setLoading(false); }',
          reasoning: 'Calling loadProfile(1) then loadProfile(2) lets response 1 overwrite profile 2 and clear loading prematurely.',
          output: 'Guard with monotonic token: const t = ++token; if (ctrl) ctrl.abort(); ... after await: if (t !== token) return; setProfile(p); finally { if (t === token) setLoading(false); }'
        },
        evaluationRubric: [
          'Flags all stale-write windows across awaits.',
          'Pairs AbortController with a monotonic sequence guard.',
          'Ignores AbortError cleanly while surfacing real errors.',
          'Verifies behavior with deterministic deferred-promise tests.'
        ]
      }
    },

    /* ======================================================================
       MATHEMATICS (4 Lessons)
       ====================================================================== */
    {
      id: 'math-matrix-eigenvalues',
      title: 'Compute 2x2 Eigenvalues & Eigenvectors Step by Step',
      subject: 'mathematics',
      subcategory: 'Linear Algebra',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['linear-algebra', 'eigenvalues', 'matrices', 'proof'],
      summary: 'Find exact eigenvalues and eigenvectors of a 2x2 matrix using the trace-determinant characteristic polynomial and verify every pair with Av = λv.',
      prerequisites: ['Matrix-vector multiplication', 'Solving quadratic equations'],
      learningOutcomes: [
        'Form det(A - λI) = λ² - tr(A)λ + det(A) = 0 cleanly.',
        'Solve the null space (A - λI)v = 0 for each eigenvalue.',
        'Verify results immediately with trace, determinant, and Av = λv checks.'
      ],
      humanGuide: {
        context: 'Eigenvalues reveal the principal scaling axes of a linear transformation — foundational for PCA, differential equations, stability analysis, and PageRank.',
        steps: [
          {
            id: 'eig-1',
            title: 'Compute trace and determinant of A',
            instruction: 'For A = [[a, b], [c, d]], compute tr(A) = a + d and det(A) = ad - bc. These immediately give the characteristic polynomial.',
            snippet: 'λ² - tr(A)·λ + det(A) = 0\nExample A = [[4, 1], [2, 3]] -> tr = 7, det = 10',
            pitfall: 'Forgetting the minus sign on the trace term yields negated eigenvalues.',
            tip: 'Later, confirm λ₁ + λ₂ = tr(A) and λ₁·λ₂ = det(A) to catch arithmetic mistakes instantly.'
          },
          {
            id: 'eig-2',
            title: 'Solve the quadratic for λ₁ and λ₂',
            instruction: 'Factor or apply the quadratic formula. Remember complex conjugate pairs are valid over ℂ when the discriminant is negative.',
            snippet: 'λ² - 7λ + 10 = (λ - 5)(λ - 2) = 0  =>  λ₁ = 5, λ₂ = 2',
            pitfall: 'Dropping a negative discriminant instead of noting rotational/complex eigenvalues.',
            tip: 'If det(A) = 0, then λ = 0 is automatically one of your eigenvalues.'
          },
          {
            id: 'eig-3',
            title: 'Solve (A - λI)v = 0 for each λ',
            instruction: 'Subtract λ from the diagonal entries and find a nonzero vector orthogonal to the rows.',
            snippet: 'For λ₁ = 5: A - 5I = [[-1, 1], [2, -2]] -> -x + y = 0 -> v₁ = [1, 1]\nFor λ₂ = 2: A - 2I = [[2, 1], [2, 1]] -> 2x + y = 0 -> v₂ = [1, -2]',
            pitfall: 'Allowing the zero vector v = [0, 0] — eigenvectors must be nonzero by definition.',
            tip: 'The rows of (A - λI) for a 2x2 matrix must be linearly dependent; if not, recheck λ.'
          },
          {
            id: 'eig-4',
            title: 'Verify directly with A·v = λ·v',
            instruction: 'Multiply the original matrix A by each eigenvector v and confirm you get λv exactly.',
            snippet: 'A·v₁ = [4+1, 2+3] = [5, 5] = 5·[1, 1] ✓\nA·v₂ = [4-2, 2-6] = [2, -4] = 2·[1, -2] ✓',
            pitfall: 'Skipping the substitution check hides sign flips in eigenvectors.',
            tip: 'Any nonzero scalar multiple c·v is also an eigenvector for the same λ.'
          }
        ],
        practice: {
          type: 'input',
          prompt: 'For A = [[4, 1], [2, 3]], what is the larger eigenvalue λ₁?',
          acceptedPatterns: ['^5(\\.0+)?$'],
          numericAnswer: 5,
          tolerance: 0.001,
          hint: 'Trace is 4 + 3 = 7 and determinant is 4*3 - 1*2 = 10. Factor λ² - 7λ + 10 = 0.',
          explanation: 'λ² - 7λ + 10 = (λ - 5)(λ - 2) = 0, so the eigenvalues are 5 and 2. Check: 5 + 2 = 7 (trace) and 5 × 2 = 10 (determinant).'
        }
      },
      aiPlaybook: {
        role: 'Symbolic Linear Algebra Tutor & Verifier Agent',
        objective: 'Compute exact eigenvalues and eigenvectors of a 2x2 matrix while showing trace/determinant sanity checks and direct Av = λv verification.',
        inputs: [
          { name: 'matrix', type: 'array', required: true, description: '2x2 numeric array [[a, b], [c, d]].' }
        ],
        outputs: [
          { name: 'characteristicPolynomial', type: 'string', description: 'Formatted λ² - tr(A)λ + det(A) = 0.' },
          { name: 'eigenvalues', type: 'array', description: 'Both eigenvalues (real or complex).' },
          { name: 'eigenvectors', type: 'array', description: 'Nonzero basis vectors for each eigenspace.' },
          { name: 'verification', type: 'object', description: 'Trace check, determinant check, and Av - λv residuals.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Compute tr = a + d and det = a*d - b*c.',
            toolHint: 'Exact arithmetic',
            verification: 'Polynomial written as λ² - tr*λ + det = 0.',
            fallback: 'Reject non-2x2 inputs with explicit dimension error.'
          },
          {
            step: 2,
            action: 'Compute discriminant D = tr² - 4*det and solve λ = (tr ± sqrt(D)) / 2.',
            toolHint: 'Quadratic formula',
            verification: 'λ₁ + λ₂ == tr and λ₁ * λ₂ == det within 1e-9.',
            fallback: 'If D < 0, express exact complex conjugate pair a ± bi.'
          },
          {
            step: 3,
            action: 'For each λ, compute nonzero null-space vector(s) of A - λI.',
            toolHint: 'Row reduction / orthogonal pick',
            verification: 'Vector is nonzero; repeated eigenvalue checks geometric multiplicity (1 vs 2).',
            fallback: 'If A == λI (scalar matrix), return standard basis [1,0] and [0,1].'
          },
          {
            step: 4,
            action: 'Compute residual ||A*v - λ*v|| for each eigenpair.',
            toolHint: 'Matrix-vector product',
            verification: 'Residual equals 0 (or < 1e-9 floating point).',
            fallback: 'Recompute null space if residual exceeds tolerance.'
          }
        ],
        guardrails: [
          'Never return [0, 0] as an eigenvector.',
          'Explicitly flag defective (non-diagonalizable) matrices with repeated λ and geometric multiplicity 1.',
          'Show exact radicals/fractions when clean rather than premature rounding.'
        ],
        antiPatterns: [
          'Omitting the Av = λv verification check.',
          'Assuming all real matrices have real eigenvalues.',
          'Dropping the negative sign in -tr(A)λ.'
        ],
        fewShotExample: {
          input: 'matrix=[[2, 1], [0, 2]]',
          reasoning: 'tr=4, det=4 => (λ-2)² = 0 => repeated λ=2. A - 2I = [[0,1],[0,0]] has rank 1, so nullity is 1: only v=[1,0] (defective matrix).',
          output: 'eigenvalues=[2, 2]; eigenvectors=[[1, 0]]; diagonalizable=false; residual=0.'
        },
        evaluationRubric: [
          'Correctly uses trace and determinant.',
          'Handles complex and repeated eigenvalues accurately.',
          'Checks trace, determinant, and Av = λv residuals.',
          'Never outputs zero vector.'
        ]
      }
    },
    {
      id: 'math-bayes-posterior',
      title: 'Apply Bayes’ Theorem to Base-Rate & Diagnostic Problems',
      subject: 'mathematics',
      subcategory: 'Probability & Statistics',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['probability', 'bayes', 'statistics', 'base-rate'],
      summary: 'Avoid the base-rate fallacy by calculating exact posterior probabilities using priors, likelihoods, and the law of total probability (or 1,000-case natural frequencies).',
      prerequisites: ['Fractions, decimals, and percentages', 'Conditional probability notation P(A|B)'],
      learningOutcomes: [
        'Translate sensitivity, specificity, and prevalence into P(E|H) and P(E|¬H).',
        'Compute P(E) via the law of total probability before dividing.',
        'Sanity-check counterintuitive results using a natural frequency table.'
      ],
      humanGuide: {
        context: 'A 99% accurate test sounds like a positive result means 99% certainty. When the condition is rare (e.g., 1%), false positives outnumber true positives unless you incorporate the base rate.',
        steps: [
          {
            id: 'bay-1',
            title: 'List the exact prior and conditional likelihoods',
            instruction: 'Write down H (hypothesis/disease), E (evidence/positive test), prior P(H), true-positive rate P(E|H), and false-positive rate P(E|¬H).',
            snippet: 'P(H) = 0.01  |  P(¬H) = 0.99\nP(E|H) = 0.99 (sensitivity)  |  P(E|¬H) = 0.05 (false positive)',
            pitfall: 'Confusing specificity (true negative rate P(¬E|¬H)) with false-positive rate P(E|¬H) = 1 - specificity.',
            tip: 'Always verify P(H) + P(¬H) = 1.'
          },
          {
            id: 'bay-2',
            title: 'Compute total probability of the evidence P(E)',
            instruction: 'Sum both ways the evidence can happen: true positives plus false positives.',
            snippet: 'P(E) = P(E|H)·P(H) + P(E|¬H)·P(¬H)\nP(E) = (0.99)(0.01) + (0.05)(0.99) = 0.0099 + 0.0495 = 0.0594',
            pitfall: 'Forgetting the denominator P(E) confuses joint probability P(H ∩ E) with posterior P(H|E).',
            tip: 'Notice false positives (0.0495) are 5x larger than true positives (0.0099)!'
          },
          {
            id: 'bay-3',
            title: 'Divide true positives by total positives',
            instruction: 'Apply Bayes’ rule to compute the exact posterior probability.',
            snippet: 'P(H|E) = 0.0099 / 0.0594 = 1/6 ≈ 0.1667 (16.7%)',
            pitfall: 'Reporting P(E|H) as P(H|E) — the classic prosecutor/base-rate fallacy.',
            tip: 'Double-check using natural frequencies out of 10,000 people: 99 true positives out of 99 + 495 = 594 total positives.'
          },
          {
            id: 'bay-4',
            title: 'Check range and intuition',
            instruction: 'Confirm 0 <= P(H|E) <= 1 and verify that a second independent positive test updates using the new posterior (16.7%) as the next prior.',
            snippet: 'Check: 99 / 594 = 1 / 6 ≈ 16.67% ✓',
            pitfall: 'Reusing the original 1% prior when chaining sequential evidence.',
            tip: 'Natural frequency tables make communicating Bayesian results to non-technical stakeholders effortless.'
          }
        ],
        practice: {
          type: 'input',
          prompt: 'With P(H) = 0.01, P(E|H) = 0.99, and P(E|¬H) = 0.05, what is P(H|E) expressed as a percentage rounded to 1 decimal place (e.g., 16.7)?',
          acceptedPatterns: ['^16\\.6[67]%?$', '^16\\.7%?$'],
          numericAnswer: 16.7,
          tolerance: 0.15,
          hint: 'Divide true positives (0.0099) by total positives (0.0099 + 0.0495 = 0.0594), then multiply by 100.',
          explanation: 'P(H|E) = (0.99 × 0.01) / (0.99 × 0.01 + 0.05 × 0.99) = 0.0099 / 0.0594 = 1/6 ≈ 16.67% (16.7%).'
        }
      },
      aiPlaybook: {
        role: 'Bayesian Inference & Statistical Reasoning Agent',
        objective: 'Compute exact posterior probabilities using Bayes’ theorem and cross-check every result with a natural frequency contingency table.',
        inputs: [
          { name: 'prior', type: 'number', required: true, description: 'Base rate P(H) in [0, 1].' },
          { name: 'sensitivity', type: 'number', required: true, description: 'True-positive rate P(E|H) in [0, 1].' },
          { name: 'falsePositiveRate', type: 'number', required: true, description: 'P(E|¬H) in [0, 1] (or 1 - specificity).' }
        ],
        outputs: [
          { name: 'truePositiveJoint', type: 'number', description: 'P(H ∩ E).' },
          { name: 'falsePositiveJoint', type: 'number', description: 'P(¬H ∩ E).' },
          { name: 'evidenceProbability', type: 'number', description: 'P(E).' },
          { name: 'posterior', type: 'number', description: 'P(H|E) rounded cleanly plus natural frequency explanation.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Validate all input probabilities lie in [0, 1] and distinguish specificity from false-positive rate.',
            toolHint: 'Bounds check',
            verification: '0 <= prior, sensitivity, falsePositiveRate <= 1.',
            fallback: 'If specificity is given instead, compute falsePositiveRate = 1 - specificity explicitly.'
          },
          {
            step: 2,
            action: 'Compute TP = prior * sensitivity and FP = (1 - prior) * falsePositiveRate.',
            toolHint: 'Joint probabilities',
            verification: 'P(E) = TP + FP > 0.',
            fallback: 'If P(E) == 0, report posterior undefined (evidence impossible).'
          },
          {
            step: 3,
            action: 'Compute posterior = TP / (TP + FP).',
            toolHint: 'Bayes rule',
            verification: '0 <= posterior <= 1.',
            fallback: 'Compare against 10,000-subject contingency table counts.'
          },
          {
            step: 4,
            action: 'Explain why posterior differs from sensitivity when base rate is low.',
            toolHint: 'Natural frequency summary',
            verification: 'TP count and FP count match posterior ratio exactly.',
            fallback: 'Provide odds form if requested.'
          }
        ],
        guardrails: [
          'Never equate P(E|H) with P(H|E).',
          'State clearly if input wording used specificity vs false-positive rate.',
          'Flag conditional independence assumptions before chaining multiple tests.'
        ],
        antiPatterns: [
          'Ignoring the base rate P(H).',
          'Rounding intermediate products prematurely.',
          'Dividing by zero when P(E) = 0.'
        ],
        fewShotExample: {
          input: 'prior=0.02, sensitivity=0.90, falsePositiveRate=0.10',
          reasoning: 'TP = 0.018, FP = 0.098, P(E) = 0.116. Out of 1,000 items: 18 TP, 98 FP -> 18/116.',
          output: 'posterior=0.1552 (15.52%); naturalFrequency="18 true positives out of 116 total positives."'
        },
        evaluationRubric: [
          'Correctly distinguishes sensitivity, specificity, and false-positive rate.',
          'Computes total evidence P(E) accurately.',
          'Cross-checks result with a natural frequency table.',
          'Checks probability bounds and zero-denominator edge cases.'
        ]
      }
    },
    {
      id: 'math-gradient-descent',
      title: 'Optimize a Differentiable Function with Gradient Descent',
      subject: 'mathematics',
      subcategory: 'Calculus & Optimization',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['calculus', 'optimization', 'gradient-descent', 'ml'],
      summary: 'Execute, verify, and stabilize gradient descent updates by computing exact derivatives, choosing safe learning rates, and applying clear stopping criteria.',
      prerequisites: ['Basic derivatives', 'Function evaluation and iteration'],
      learningOutcomes: [
        'Derive the exact update rule x_{t+1} = x_t - η·∇f(x_t).',
        'Diagnose divergence from an oversized learning rate η.',
        'Check convergence using gradient norm and monotonic loss decrease.'
      ],
      humanGuide: {
        context: 'Gradient descent powers regression, neural networks, and numerical solvers. Stepping cleanly downhill requires an accurate gradient and a properly bounded step size.',
        steps: [
          {
            id: 'gd-1',
            title: 'Differentiate the objective function carefully',
            instruction: 'Compute the exact derivative (or partial derivatives for multivariable f). Verify numerically with finite differences if the formula is complex.',
            snippet: 'f(x) = (x - 3)² + 2   =>   f\'(x) = 2(x - 3)',
            pitfall: 'A single sign error sends iterates uphill toward infinity.',
            tip: 'Check with (f(x+h) - f(x-h)) / (2h) for h = 1e-5 whenever implementing gradients in code.'
          },
          {
            id: 'gd-2',
            title: 'Choose a stable learning rate η',
            instruction: 'For L-smooth functions (like f(x) = (x-3)² where f\'\'(x) = L = 2), stability requires 0 < η < 2/L.',
            snippet: 'f\'\'(x) = 2  =>  stable for 0 < η < 1.0  (pick η = 0.25)',
            pitfall: 'Setting η >= 2/L causes oscillation that diverges rather than converging.',
            tip: 'If loss increases after a step, cut η in half immediately.'
          },
          {
            id: 'gd-3',
            title: 'Run iterative updates and track loss',
            instruction: 'Subtract η times the gradient at the current point (never add for minimization).',
            snippet: 'x₀ = 11, η = 0.25\nt=0: f\'(11) = 16 -> x₁ = 11 - 0.25(16) = 7\nt=1: f\'(7) = 8   -> x₂ = 7 - 0.25(8) = 5',
            pitfall: 'Forgetting to recompute f\'(x_t) using the updated x_t at each step.',
            tip: 'Track (t, x_t, f(x_t), |f\'(x_t)|) in a compact table.'
          },
          {
            id: 'gd-4',
            title: 'Stop on gradient tolerance or max iterations',
            instruction: 'Terminate when |∇f(x_t)| < ε (e.g., 1e-6) or step change < ε, with a hard iteration cap to prevent infinite loops.',
            snippet: 'Stop condition: Math.abs(grad) < 1e-6 || iter >= 10000',
            pitfall: 'Running with no iteration cap on a plateau or diverging step size.',
            tip: 'Verify a stationary point is a minimum (not a saddle/maximum) via second derivative or neighboring points.'
          }
        ],
        practice: {
          type: 'input',
          prompt: 'Minimize f(x) = (x - 3)² + 2 starting at x₀ = 11 with learning rate η = 0.25. What is x₁ after one gradient descent step?',
          acceptedPatterns: ['^7(\\.0+)?$'],
          numericAnswer: 7,
          tolerance: 0.001,
          hint: 'f\'(x) = 2(x - 3). Compute f\'(11), multiply by 0.25, and subtract from 11.',
          explanation: 'f\'(11) = 2(11 - 3) = 16. Update: x₁ = x₀ - η·f\'(x₀) = 11 - 0.25 × 16 = 11 - 4 = 7.'
        }
      },
      aiPlaybook: {
        role: 'Numerical Optimization Agent',
        objective: 'Run or verify gradient descent on a differentiable objective with finite-difference gradient checking, stability guardrails, and convergence metrics.',
        inputs: [
          { name: 'objective', type: 'string', required: true, description: 'Differentiable objective function f(x).' },
          { name: 'initialPoint', type: 'number', required: true, description: 'Starting value x₀.' },
          { name: 'learningRate', type: 'number', required: true, description: 'Positive step size η.' },
          { name: 'maxSteps', type: 'integer', required: false, description: 'Iteration cap (default: 1000).' }
        ],
        outputs: [
          { name: 'derivative', type: 'string', description: 'Analytic gradient formula.' },
          { name: 'trace', type: 'array', description: 'Sampled iteration history of x, f(x), and gradient.' },
          { name: 'status', type: 'string', description: 'CONVERGED, MAX_STEPS, or DIVERGED.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Derive analytic gradient and cross-check at x₀ using central finite difference.',
            toolHint: 'Numeric grad check',
            verification: '|grad_analytic - grad_numeric| < 1e-5.',
            fallback: 'Abort and fix derivative before running iterations.'
          },
          {
            step: 2,
            action: 'Validate learningRate > 0 and detect Lipschitz curvature bound if quadratic/convex.',
            toolHint: 'Stability bound check',
            verification: 'Warn if η >= 2/L.',
            fallback: 'Propose smaller η or backtracking line search.'
          },
          {
            step: 3,
            action: 'Iterate x_{t+1} = x_t - η * grad(x_t), monitoring for NaN/Infinity or rising loss.',
            toolHint: 'Update loop',
            verification: 'Loss decreases monotonically (or within tolerance).',
            fallback: 'Stop early and report DIVERGED with recommended smaller η.'
          },
          {
            step: 4,
            action: 'Stop when |grad| < 1e-6 or maxSteps reached; verify local curvature.',
            toolHint: 'Convergence report',
            verification: 'Stationary point verified with finite f(x).',
            fallback: 'Suggest multi-start for non-convex objectives.'
          }
        ],
        guardrails: [
          'Always enforce a positive learning rate and finite iteration cap.',
          'Check analytic gradients numerically before optimizing.',
          'Distinguish global minima (convex) from local minima/saddles (non-convex).'
        ],
        antiPatterns: [
          'Using + instead of - for minimization.',
          'Ignoring loss divergence or NaN values.',
          'Claiming global optimality on non-convex functions without proof.'
        ],
        fewShotExample: {
          input: 'f(x)=(x-3)^2+2, x0=11, eta=0.25',
          reasoning: 'f\'(x)=2(x-3), L=2 so 0<eta<1 is stable. x1=11-0.25*16=7, x2=5, x3=4 -> converges smoothly to x*=3, f(x*)=2.',
          output: 'status="CONVERGED"; xStar=3; fMin=2; trace=[{t:0,x:11,f:66},{t:1,x:7,f:18},{t:2,x:5,f:6}].'
        },
        evaluationRubric: [
          'Analytic derivative verified cleanly.',
          'Learning rate stability evaluated.',
          'Subtraction sign and recomputation correct at each step.',
          'Includes explicit stopping criteria and divergence guard.'
        ]
      }
    },
    {
      id: 'math-induction-proof',
      title: 'Construct a Rigorous Mathematical Induction Proof',
      subject: 'mathematics',
      subcategory: 'Discrete Math & Logic',
      difficulty: 'Advanced',
      estimatedMinutes: 25,
      tags: ['discrete-math', 'induction', 'proofs', 'logic'],
      summary: 'Prove universally quantified statements over integers cleanly by structuring the base case, inductive hypothesis, explicit inductive step, and conclusion without circular reasoning.',
      prerequisites: ['Algebraic manipulation', 'Summation notation (Σ)'],
      learningOutcomes: [
        'Write a non-circular inductive hypothesis for an arbitrary k >= n₀.',
        'Transform the k+1 LHS step-by-step using the hypothesis to reach the RHS.',
        'Catch classic induction pitfalls like unverified base cases and missing edge transitions.'
      ],
      humanGuide: {
        context: 'Induction is how we prove loop invariants, recursive algorithm correctness, and summation identities hold for infinitely many inputs — not just the first five examples.',
        steps: [
          {
            id: 'ind-1',
            title: 'State the predicate P(n) and exact domain',
            instruction: 'Define P(n) explicitly and specify the starting integer n₀ (e.g., all integers n >= 1).',
            snippet: 'P(n): 1 + 2 + ... + n = n(n + 1) / 2  for all integers n >= 1.',
            pitfall: 'Leaving the domain ambiguous (does n start at 0, 1, or 2?).',
            tip: 'Write P(k+1) in the margin as your target expression so you know where the algebra must land.'
          },
          {
            id: 'ind-2',
            title: 'Prove the base case explicitly',
            instruction: 'Evaluate the left-hand side and right-hand side separately at n = n₀ and show they match.',
            snippet: 'Base case n = 1:  LHS = 1.  RHS = 1(1 + 1)/2 = 1.  LHS = RHS, so P(1) holds.',
            pitfall: 'Setting LHS = RHS in advance and simplifying down to 1 = 1 assumes what you are proving.',
            tip: 'If the inductive step jumps by 2 (e.g., postage stamp problem), prove two base cases.'
          },
          {
            id: 'ind-3',
            title: 'Assume P(k) for an arbitrary k >= n₀',
            instruction: 'Never assume P(n) for "all n". Fix an arbitrary k >= n₀ and assume only P(k) holds.',
            snippet: 'Inductive Hypothesis (IH): Assume for some integer k >= 1 that 1 + ... + k = k(k + 1) / 2.',
            pitfall: 'Writing "Assume P(n) is true for all n" begs the question.',
            tip: 'Explicitly cite "(by IH)" on the exact line where you substitute the hypothesis.'
          },
          {
            id: 'ind-4',
            title: 'Execute the inductive step cleanly to P(k+1)',
            instruction: 'Start from LHS(k+1), isolate LHS(k), apply the IH once, and simplify algebraically into RHS(k+1). Conclude by mathematical induction.',
            snippet: 'LHS(k+1) = (1 + ... + k) + (k + 1)\n         = k(k + 1)/2 + (k + 1)   [by IH]\n         = (k + 1)(k/2 + 1)\n         = (k + 1)(k + 2)/2 = RHS(k+1).',
            pitfall: 'Working backward from assuming P(k+1) without checking reversibility.',
            tip: 'End with a one-sentence conclusion invoking the Principle of Mathematical Induction.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Which line represents a logically valid inductive hypothesis when proving P(n) for all integers n >= 1?',
          options: [
            'Assume P(k) holds for some arbitrary integer k >= 1.',
            'Assume P(n) holds for all integers n >= 1.',
            'Assume P(k+1) holds and simplify until P(k) appears.',
            'Check P(1), P(2), P(3), and P(4) to conclude P(n) holds.'
          ],
          correctIndex: 0,
          hint: 'The inductive step proves the implication ∀k >= n₀, P(k) -> P(k+1).',
          explanation: 'Fixing an arbitrary k >= 1 and assuming only P(k) avoids circular reasoning while establishing the universal implication needed for induction.'
        }
      },
      aiPlaybook: {
        role: 'Formal Proof Authoring & Audit Agent',
        objective: 'Construct or audit a mathematical induction proof ensuring strict logical validity, non-circular hypothesis phrasing, explicit IH citation, and complete base cases.',
        inputs: [
          { name: 'statement', type: 'string', required: true, description: 'Predicate P(n) to prove.' },
          { name: 'startInteger', type: 'integer', required: false, description: 'Lower bound n₀ (default: 1).' },
          { name: 'mode', type: 'string', required: false, description: 'weak or strong induction.' }
        ],
        outputs: [
          { name: 'predicate', type: 'string', description: 'Formal definition of P(n) and domain.' },
          { name: 'baseCase', type: 'string', description: 'Independent LHS and RHS evaluation at n₀.' },
          { name: 'hypothesis', type: 'string', description: 'Non-circular IH for arbitrary k >= n₀.' },
          { name: 'inductiveStep', type: 'string', description: 'Chain of equalities/inequalities from LHS(k+1) to RHS(k+1).' },
          { name: 'auditFlags', type: 'array', description: 'Checks for circularity, missing base cases, or invalid edge transitions.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Normalize P(n), domain n >= n₀, and target P(k+1).',
            toolHint: 'Statement formalizer',
            verification: 'Domain and quantifiers are unambiguous.',
            fallback: 'Check n = n₀..n₀+3 numerically to avoid proving a false statement.'
          },
          {
            step: 2,
            action: 'Evaluate LHS(n₀) and RHS(n₀) separately.',
            toolHint: 'Direct evaluation',
            verification: 'LHS(n₀) == RHS(n₀) with zero circular steps.',
            fallback: 'Disprove with counterexample immediately if base case fails.'
          },
          {
            step: 3,
            action: 'State weak IH (P(k)) or strong IH (P(j) for n₀ <= j <= k) for arbitrary k >= n₀.',
            toolHint: 'Scope check',
            verification: 'Does not quantify "for all n" inside the assumption.',
            fallback: 'Switch to strong induction if step references k-1 or k/2.'
          },
          {
            step: 4,
            action: 'Transform LHS(k+1) -> RHS(k+1) citing [by IH] and conclude.',
            toolHint: 'Equational chain',
            verification: 'Every step is justified and valid at k = n₀.',
            fallback: 'If transition fails at k = n₀ (like the classic "all horses same color" flaw), add extra base case or flag invalid proof.'
          }
        ],
        guardrails: [
          'Always test small values numerically before attempting a proof.',
          'Flag the transition k = n₀ -> n₀ + 1 explicitly to catch empty-overlap bugs.',
          'Never skip justification on the step that invokes the inductive hypothesis.'
        ],
        antiPatterns: [
          'Assuming P(n) for all n in the inductive hypothesis.',
          'Testing only small examples and declaring the theorem proven.',
          'Forgetting secondary base cases for step size > 1 or strong induction.'
        ],
        fewShotExample: {
          input: 'Prove 2^n > n for all integers n >= 0.',
          reasoning: 'Base n=0: 2^0=1 > 0. IH: assume 2^k > k for arbitrary k >= 0. Step: 2^(k+1) = 2*2^k = 2^k + 2^k > k + 2^k >= k + 1 (since 2^k >= 1 for k >= 0).',
          output: 'Valid proof by weak induction; key bound 2^k >= 1 verified at k = 0.'
        },
        evaluationRubric: [
          'Predicate and domain clearly stated.',
          'Base case checks LHS and RHS independently.',
          'IH fixes arbitrary k >= n₀ without circularity.',
          'Inductive step validates boundary k = n₀ and cites IH explicitly.'
        ]
      }
    },

    /* ======================================================================
       DESIGN (4 Lessons)
       ====================================================================== */
    {
      id: 'design-wcag-contrast-audit',
      title: 'Audit & Remediate Color Contrast for WCAG AA/AAA',
      subject: 'design',
      subcategory: 'Accessibility & Contrast',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['accessibility', 'wcag', 'contrast', 'color'],
      summary: 'Compute relative luminance and contrast ratios accurately, verify normal/large text and UI component thresholds, and adjust lightness without breaking brand identity.',
      prerequisites: ['Hex/RGB color values', 'Basic CSS color tokens'],
      learningOutcomes: [
        'Apply the correct WCAG 2.2 ratio thresholds (4.5:1, 3:1, 7:1).',
        'Audit foreground/background pairs across hover, disabled, and dark-mode states.',
        'Remediate failing tokens by shifting lightness while preserving hue.'
      ],
      humanGuide: {
        context: 'Pale gray captions and bright pastel buttons often look sleek on a calibrated monitor but become unreadable for millions of users or anyone outdoors on a phone.',
        steps: [
          {
            id: 'wcag-1',
            title: 'Classify each element into its WCAG threshold',
            instruction: 'Separate normal text (<24px regular or <18.66px bold), large text (>=24px regular or >=18.66px bold), and non-text UI boundaries/icons.',
            snippet: 'WCAG AA: Normal text >= 4.5:1 | Large text >= 3.0:1 | UI & Focus rings >= 3.0:1\nWCAG AAA: Normal text >= 7.0:1 | Large text >= 4.5:1',
            pitfall: 'Applying the 3:1 large-text rule to 14px bold labels or 16px body copy.',
            tip: 'Buttons need sufficient contrast both for the label vs button fill AND the button fill vs surrounding page when no border exists.'
          },
          {
            id: 'wcag-2',
            title: 'Measure exact contrast ratio using relative luminance',
            instruction: 'Convert sRGB channels to linear space, compute L = 0.2126R + 0.7152G + 0.0722B, then calculate (L_light + 0.05) / (L_dark + 0.05).',
            snippet: 'White (#FFFFFF, L=1.0) vs Black (#000000, L=0.0) => 1.05 / 0.05 = 21.0:1\nWhite vs #767676 => 4.54:1 (passes AA normal)',
            pitfall: 'Eyeballing contrast or checking only the light theme while ignoring dark mode.',
            tip: 'Use #767676 or darker on white for neutral muted text (avoid #999999 which is only 2.85:1).'
          },
          {
            id: 'wcag-3',
            title: 'Adjust lightness instead of replacing the brand hue',
            instruction: 'Keep hue and roughly similar saturation, but step lightness darker (on light surfaces) or lighter (on dark surfaces) until the ratio clears the target with a small margin.',
            snippet: 'Example: #3b82f6 with white text is 3.68:1 (FAIL AA normal) -> darken to #2563eb (5.17:1, PASS AA)',
            pitfall: 'Flipping white text on a bright yellow/cyan accent instead of computing whether dark ink (#0f172a) achieves much higher contrast.',
            tip: 'Compute both #000000 and #FFFFFF ink candidates automatically (like --d-accent-ink in theme-sync.js).'
          },
          {
            id: 'wcag-4',
            title: 'Re-audit interactive states',
            instruction: 'Verify hover, active, focus-visible ring, placeholder text, and inline links (remember links need either 3:1 contrast against surrounding text OR an underline).',
            snippet: 'Do not remove :focus-visible outlines unless replaced with >= 3:1 high-visibility rings.',
            pitfall: 'Passing resting state contrast while hover state drops below 4.5:1.',
            tip: 'Pair color changes with iconography or text for status indicators (color-blind safety).'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'What is the minimum WCAG 2.2 AA contrast ratio required for standard 14px regular body text?',
          options: [
            '4.5:1',
            '3.0:1',
            '2.0:1',
            '7.0:1'
          ],
          correctIndex: 0,
          hint: '3.0:1 is only for large text and UI components; 7.0:1 is AAA.',
          explanation: 'Standard text below 24px regular (or 18.66px bold) must meet at least 4.5:1 under WCAG AA. 7.0:1 is the stricter AAA level.'
        }
      },
      aiPlaybook: {
        role: 'Accessibility & Color Systems Auditor Agent',
        objective: 'Evaluate foreground/background hex token pairs against WCAG 2.2 AA/AAA contrast ratios and suggest minimal lightness-shifted fixes.',
        inputs: [
          { name: 'pairs', type: 'array', required: true, description: 'List of { name, fg, bg, role } token pairs.' },
          { name: 'targetLevel', type: 'string', required: false, description: 'AA (default) or AAA.' }
        ],
        outputs: [
          { name: 'results', type: 'array', description: 'Per-pair computed ratio, required threshold, and PASS/FAIL.' },
          { name: 'remediations', type: 'array', description: 'Minimal adjusted hex values preserving hue and clearing target ratio.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Parse hex/RGB strings and map each pair role to its required threshold.',
            toolHint: 'Threshold table',
            verification: 'normal_text=4.5 (AA)/7.0 (AAA), large_text=3.0/4.5, ui_component=3.0.',
            fallback: 'Reject malformed colors instead of guessing.'
          },
          {
            step: 2,
            action: 'Linearize sRGB channels (c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)^2.4) and compute contrast ratio.',
            toolHint: 'WCAG luminance formula',
            verification: 'White/Black returns 21.0:1.',
            fallback: 'Composite alpha-transparent colors over background before measuring.'
          },
          {
            step: 3,
            action: 'For failing pairs, binary-search HSL lightness toward darker or lighter ink until ratio >= target + 0.1 margin.',
            toolHint: 'Minimal lightness shift',
            verification: 'Remediated pair preserves hue and passes target level.',
            fallback: 'Offer contrasting ink (#000000 or #FFFFFF) when accent fill must stay fixed.'
          },
          {
            step: 4,
            action: 'Emit summary of pass count, fail count, and copy-ready CSS custom property updates.',
            toolHint: 'CSS token diff',
            verification: 'No failing pairs remain without an actionable fix.',
            fallback: 'Flag decorative/logo exceptions separately.'
          }
        ],
        guardrails: [
          'Always compute exact sRGB linearized luminance — never estimate contrast visually.',
          'Preserve brand hue unless the hue itself cannot meet contrast against the target surface.',
          'Check both light and dark themes when both exist.'
        ],
        antiPatterns: [
          'Using 3:1 for small body or caption text.',
          'Leaving placeholder text unreadably faint.',
          'Using pure color alone to convey error or success state.'
        ],
        fewShotExample: {
          input: '{ name: "primary-btn", fg: "#FFFFFF", bg: "#3B82F6", role: "normal_text" }, targetLevel="AA"',
          reasoning: 'Ratio is 3.68:1 < 4.5:1 (FAIL). Darken bg slightly along blue hue to #2563EB -> ratio 5.17:1 (PASS).',
          output: 'FAIL (3.68:1, needs 4.5:1). Recommended fix: change bg to #2563EB (5.17:1) or fg to #0F172A (5.44:1).'
        },
        evaluationRubric: [
          'Uses exact sRGB linearization formula.',
          'Applies role-specific WCAG thresholds accurately.',
          'Suggests minimal hue-preserving remediations.',
          'Covers interactive and theme-variant states.'
        ]
      }
    },
    {
      id: 'design-token-architecture',
      title: 'Structure a 3-Tier Design Token System',
      subject: 'design',
      subcategory: 'Design Systems & Tokens',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['design-systems', 'tokens', 'css-variables', 'theming'],
      summary: 'Separate raw palettes, semantic roles, and component-scoped tokens so multi-theme UIs scale cleanly without brittle hard-coded hex values.',
      prerequisites: ['CSS custom properties (--var)', 'Basic UI theming concepts'],
      learningOutcomes: [
        'Organize tokens cleanly into Primitive, Semantic, and Component tiers.',
        'Name tokens by intent (e.g., --color-surface-elevated) rather than appearance (--light-gray).',
        'Enable instant dark/light/brand themes by overriding only the semantic tier.'
      ],
      humanGuide: {
        context: 'Hard-coding `#f4f4f5` in 80 stylesheets turns a dark-mode rollout or rebrand into a week-long find-and-replace nightmare. A 3-tier token stack decouples values from meaning.',
        steps: [
          {
            id: 'tok-1',
            title: 'Tier 1: Define Primitive (raw scale) tokens',
            instruction: 'Create numbered, context-free scales for color, spacing, radius, and typography. Never reference these directly inside components.',
            snippet: '--blue-500: #2563eb;\n--slate-900: #0f172a;\n--space-2: 0.5rem;\n--space-4: 1rem;',
            pitfall: 'Using `--blue-500` directly on a button locks your brand theme permanently.',
            tip: 'Use a predictable geometric spacing base (e.g., 4px / 0.25rem steps).'
          },
          {
            id: 'tok-2',
            title: 'Tier 2: Map Semantic (intent) tokens',
            instruction: 'Alias primitives to meaning-based roles: surface, text, border, accent, danger, focus. Switch themes exclusively at this layer.',
            snippet: '[data-theme="light"] { --surface: var(--slate-50); --ink: var(--slate-900); --accent: var(--blue-600); }\n[data-theme="dark"]  { --surface: var(--slate-900); --ink: var(--slate-50); --accent: var(--blue-400); }',
            pitfall: 'Naming a semantic token `--bg-white` breaks the moment dark mode renders it charcoal.',
            tip: 'Always pair every accent/fill token with a matching `-ink` foreground token for guaranteed contrast.'
          },
          {
            id: 'tok-3',
            title: 'Tier 3: Add Component tokens sparingly',
            instruction: 'Only introduce component-scoped tokens when a widget needs independent override capability (e.g., `--btn-primary-bg: var(--accent)`).',
            snippet: '.btn-primary {\n  --btn-bg: var(--accent);\n  --btn-fg: var(--accent-ink);\n  background: var(--btn-bg);\n  color: var(--btn-fg);\n}',
            pitfall: 'Creating 15 component tokens for every trivial card multiplies maintenance overhead with zero value.',
            tip: 'Keep Tier 3 aliasing Tier 2, never Tier 1.'
          },
          {
            id: 'tok-4',
            title: 'Lint for raw values and orphan tokens',
            instruction: 'Scan component CSS for raw hex codes, arbitrary pixel gaps, and broken `var()` fallbacks before shipping.',
            snippet: 'Rule: zero raw #hex outside tokens.css; every semantic pair verified for WCAG AA.',
            pitfall: 'Leaving legacy one-off overrides that silently win via CSS specificity.',
            tip: 'Document deprecated tokens with replacement names before deleting them.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'In a 3-tier design token system, which layer should a dark-mode override block (`[data-theme="dark"]`) redefine?',
          options: [
            'Tier 2: Semantic tokens (mapping roles to different primitives)',
            'Tier 1: Raw primitive scale values (making --white mean black)',
            'Inline style attributes on every button element',
            'JavaScript click handlers on each page'
          ],
          correctIndex: 0,
          hint: 'Tier 1 names stay truthful; Tier 2 changes which primitive plays each semantic role.',
          explanation: 'Redefining semantic tokens (e.g., `--surface`, `--ink`, `--accent`) keeps primitive scales honest and lets every component adapt automatically without touching component CSS.'
        }
      },
      aiPlaybook: {
        role: 'Design Systems Architecture Agent',
        objective: 'Convert ad-hoc CSS colors, spacing, and typography into a maintainable 3-tier token stack (Primitive -> Semantic -> Component) with light/dark theme parity.',
        inputs: [
          { name: 'rawValues', type: 'object', required: true, description: 'Existing hex colors, font sizes, and spacing values.' },
          { name: 'themes', type: 'array', required: false, description: 'Theme names to emit (default: ["light", "dark"]).' }
        ],
        outputs: [
          { name: 'primitives', type: 'object', description: 'Tier 1 context-free scales.' },
          { name: 'semantics', type: 'object', description: 'Tier 2 role mappings per theme.' },
          { name: 'components', type: 'object', description: 'Tier 3 scoped aliases only where needed.' },
          { name: 'css', type: 'string', description: 'Copy-ready CSS custom properties block.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Deduplicate raw values into ordered Primitive scales (spacing, radius, color, type).',
            toolHint: 'Value clustering',
            verification: 'No duplicate near-identical hex values remain unnecessarily.',
            fallback: 'Flag near-duplicates (e.g., #333 vs #343434) for designer confirmation.'
          },
          {
            step: 2,
            action: 'Define intent-based Semantic tokens referencing Primitives exclusively.',
            toolHint: 'Role aliasing',
            verification: 'No appearance names (--light-blue, --white-bg) appear in Tier 2.',
            fallback: 'Include paired `-ink` tokens for every interactive surface.'
          },
          {
            step: 3,
            action: 'Map light and dark theme overrides inside Tier 2 only.',
            toolHint: 'Theme matrix',
            verification: 'Both themes define identical semantic key sets.',
            fallback: 'Warn if any foreground/background pair drops below WCAG AA.'
          },
          {
            step: 4,
            action: 'Emit minimal Tier 3 aliases and verify zero raw hex literals in component selectors.',
            toolHint: 'Token lint',
            verification: 'Every component reads Tier 2 or Tier 3 variables.',
            fallback: 'Provide migration mapping table from old literals to new tokens.'
          }
        ],
        guardrails: [
          'Never invert meaning of primitive names (e.g., making --slate-50 dark).',
          'Keep identical semantic token keys across all themes.',
          'Validate contrast ratios for every theme pair.'
        ],
        antiPatterns: [
          'Referencing Tier 1 primitives directly in component rules.',
          'Over-engineering Tier 3 tokens for every single CSS property.',
          'Encoding visual appearance in semantic token names.'
        ],
        fewShotExample: {
          input: 'rawValues={ bg: "#ffffff", text: "#111827", btn: "#2563eb" }',
          reasoning: 'Cluster raw values into slate/blue primitives, map to --surface, --ink, --accent, and add paired --accent-ink.',
          output: ':root { --slate-0:#fff; --slate-900:#111827; --blue-600:#2563eb; --surface:var(--slate-0); --ink:var(--slate-900); --accent:var(--blue-600); --accent-ink:var(--slate-0); }'
        },
        evaluationRubric: [
          'Separates Primitive, Semantic, and Component tiers cleanly.',
          'Uses intent-based naming free of color/appearance leakage.',
          'Theme switching occurs strictly at Tier 2.',
          'Includes contrast-safe paired ink tokens.'
        ]
      }
    },
    {
      id: 'design-responsive-type-grid',
      title: 'Build a Fluid Typographic Scale & 12-Column Grid',
      subject: 'design',
      subcategory: 'Layout & Typography',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['typography', 'layout', 'css-grid', 'responsive'],
      summary: 'Create legible, balanced layouts from 360px mobile to 1440px desktop using `clamp()` fluid type, optimal line lengths (`ch`), and a responsive CSS Grid.',
      prerequisites: ['Basic CSS Grid and relative units (rem, ch, vw)'],
      learningOutcomes: [
        'Keep reading measure within 55–75 characters per line.',
        'Use `clamp(min, preferred, max)` safely without breaking browser zoom.',
        'Collapse a 12-column desktop grid gracefully across breakpoints.'
      ],
      humanGuide: {
        context: 'Fixed desktop headings overflow mobile screens, while ultra-wide paragraphs stretch past 140 characters and exhaust readers. Fluid typography and bounded grids fix both cleanly.',
        steps: [
          {
            id: 'typ-1',
            title: 'Bound line length and body rhythm first',
            instruction: 'Start with readable body copy: 1rem (16px default), line-height 1.5–1.65, and max-width 60–70ch for prose blocks.',
            snippet: 'body { font-size: 1rem; line-height: 1.55; }\n.prose { max-width: 65ch; }',
            pitfall: 'Setting `font-size: 14px` or `px` globally overrides user browser accessibility defaults.',
            tip: 'Use tighter line-height (1.1–1.25) for large display headings and looser (1.5–1.65) for body copy.'
          },
          {
            id: 'typ-2',
            title: 'Build headings with zoom-safe clamp()',
            instruction: 'Mix a `rem` term with a small `vw` term inside the preferred argument so users can still zoom to 200% seamlessly.',
            snippet: 'h1 { font-size: clamp(1.75rem, 1.2rem + 2.2vw, 3rem); line-height: 1.15; }\nh2 { font-size: clamp(1.35rem, 1.05rem + 1.1vw, 2rem); line-height: 1.25; }',
            pitfall: 'Using pure `vw` (e.g., `clamp(1.5rem, 5vw, 3rem)`) can break pinch/browser zoom scaling (WCAG 1.4.4).',
            tip: 'Check that the maximum value is no more than ~2.5× the minimum so zoom always responds.'
          },
          {
            id: 'typ-3',
            title: 'Define a 12-column grid with intrinsic gaps',
            instruction: 'Use CSS Grid with `minmax(0, 1fr)` so wide code blocks or tables never blow out column widths horizontally.',
            snippet: '.grid {\n  display: grid;\n  grid-template-columns: repeat(12, minmax(0, 1fr));\n  gap: clamp(0.75rem, 0.5rem + 1vw, 1.5rem);\n}',
            pitfall: 'Writing `repeat(12, 1fr)` allows long unbreakable strings to push a column past the viewport.',
            tip: 'For card galleries, `repeat(auto-fit, minmax(min(100%, 260px), 1fr))` removes manual media queries altogether.'
          },
          {
            id: 'typ-4',
            title: 'Verify mobile, tablet, and widescreen breakpoints',
            instruction: 'Test at 360px, 768px, 1024px, and 1440px plus 200% browser zoom to verify zero horizontal scroll and clear visual hierarchy.',
            snippet: '@media (max-width: 768px) { .span-8, .span-4 { grid-column: 1 / -1; } }',
            pitfall: 'Testing only on a 1440px laptop misses overflow and cramped mobile tap targets.',
            tip: 'Ensure visual scale ratio stays consistent (e.g., 1.2–1.25 Major Third on desktop, tighter on mobile).'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Why should CSS Grid columns use `minmax(0, 1fr)` instead of plain `1fr` in responsive layouts?',
          options: [
            'It lets grid tracks shrink below their content’s min-content width, preventing overflow from long code blocks or tables',
            'It doubles rendering frame rate on mobile GPUs',
            'It automatically converts px units into rem units',
            'It hides overflowing content without scrollbars'
          ],
          correctIndex: 0,
          hint: 'By default, `1fr` behaves like `minmax(auto, 1fr)`.',
          explanation: 'Plain `1fr` defaults to a minimum size of `auto` (the content minimum), so a wide `<pre>` or URL forces the track to overflow its container. `minmax(0, 1fr)` allows proper shrinking and inner scrolling.'
        }
      },
      aiPlaybook: {
        role: 'Responsive Layout & Typography Engineer Agent',
        objective: 'Generate accessible, zoom-safe fluid type scales and overflow-proof CSS Grid layouts across mobile, tablet, and desktop viewports.',
        inputs: [
          { name: 'scaleRatio', type: 'number', required: false, description: 'Typographic ratio (e.g., 1.25).' },
          { name: 'columns', type: 'integer', required: false, description: 'Grid column count (default: 12).' },
          { name: 'maxContainerPx', type: 'integer', required: false, description: 'Max layout width (default: 1280).' }
        ],
        outputs: [
          { name: 'typeScale', type: 'object', description: 'clamp() rules and line-height for body, h3, h2, h1.' },
          { name: 'gridCss', type: 'string', description: 'Overflow-safe CSS Grid with responsive collapse rules.' },
          { name: 'checks', type: 'array', description: 'WCAG zoom, measure (ch), and overflow verification list.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Anchor body copy at 1rem with 1.5–1.65 line-height and 60–70ch prose max-width.',
            toolHint: 'Readable baseline',
            verification: 'Never forces px smaller than 16px for body text.',
            fallback: 'Adjust ch slightly if using a wider monospace font.'
          },
          {
            step: 2,
            action: 'Generate clamp(minRem, baseRem + fluidVw, maxRem) for each heading level.',
            toolHint: 'Linear viewport interpolation',
            verification: 'Preferred term includes a rem component for 200% zoom compliance.',
            fallback: 'Cap display headings tightly to avoid crowding small screens.'
          },
          {
            step: 3,
            action: 'Emit CSS Grid using minmax(0, 1fr) and bounded max-width container.',
            toolHint: 'Grid layout generator',
            verification: 'Zero horizontal overflow with long strings or code blocks.',
            fallback: 'Add overflow-x: auto wrappers for wide data tables and code snippets.'
          },
          {
            step: 4,
            action: 'Define collapse rules at tablet/mobile breakpoints and verify tap-target breathing room.',
            toolHint: 'Breakpoint checklist',
            verification: 'Clean reading order preserved at 360px, 768px, and 1440px.',
            fallback: 'Ensure DOM order matches visual priority.'
          }
        ],
        guardrails: [
          'Always include a rem component inside clamp() preferred size for accessibility zoom.',
          'Use minmax(0, 1fr) to prevent grid blowout.',
          'Keep prose lines between 45 and 75 characters.'
        ],
        antiPatterns: [
          'Pure vw typography that ignores user zoom settings.',
          'Unbounded full-width text blocks on 1440px+ monitors.',
          'Using plain 1fr tracks around unbreakable content.'
        ],
        fewShotExample: {
          input: 'scaleRatio=1.25, columns=12, maxContainerPx=1280',
          reasoning: 'Body 1rem/1.55, H1 scales fluidly between 1.75rem and 2.8rem using rem+vw, 12-col grid collapses below 768px.',
          output: '.container{max-width:80rem;margin:0 auto;padding:0 1rem}.grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:1rem}'
        },
        evaluationRubric: [
          'Body font uses relative rem units and bounded ch measure.',
          'Fluid clamp() formulas preserve 200% browser zoom.',
          'Grid tracks use minmax(0, 1fr) to prevent overflow.',
          'Explicit verification across mobile, tablet, and desktop widths.'
        ]
      }
    },
    {
      id: 'design-accessible-modal',
      title: 'Design & Specify an Accessible Modal Dialog Flow',
      subject: 'design',
      subcategory: 'Interaction & Prototyping',
      difficulty: 'Advanced',
      estimatedMinutes: 20,
      tags: ['accessibility', 'aria', 'modal', 'keyboard', 'interaction'],
      summary: 'Specify complete keyboard, focus-management, ARIA, and backdrop behavior for modal dialogs so both mouse and screen-reader users complete tasks smoothly.',
      prerequisites: ['HTML semantics and ARIA attributes', 'Keyboard navigation fundamentals'],
      learningOutcomes: [
        'Apply role="dialog", aria-modal="true", and aria-labelledby correctly.',
        'Implement opening focus, Tab focus trapping, Escape dismissal, and focus restoration.',
        'Avoid accidental data loss on backdrop clicks for destructive or form dialogs.'
      ],
      humanGuide: {
        context: 'Broken modals trap users off-screen, let Tab wander behind the overlay, forget Escape, and dump focus back to `<body>` on close. A crisp interaction spec prevents every flaw.',
        steps: [
          {
            id: 'mod-1',
            title: 'Wire proper dialog semantics',
            instruction: 'Use native `<dialog>` where suitable, or a container with `role="dialog"`, `aria-modal="true"`, and `aria-labelledby` pointing to the visible heading ID.',
            snippet: '<div role="dialog" aria-modal="true" aria-labelledby="dlg-title" hidden>\n  <h2 id="dlg-title">Delete Project</h2>\n</div>',
            pitfall: 'Adding aria-label that disagrees with the visible heading confuses screen-reader users.',
            tip: 'Use `role="alertdialog"` only for urgent, destructive confirmations requiring immediate action.'
          },
          {
            id: 'mod-2',
            title: 'Move focus intentionally on open',
            instruction: 'Save `document.activeElement` before opening, then focus the first interactive control (or the dialog heading with `tabindex="-1"` for long content / destructive confirms).',
            snippet: 'lastTrigger = document.activeElement;\nfirstFocusable.focus();',
            pitfall: 'Auto-focusing the red "Delete" button causes accidental destruction if a user hits Enter twice.',
            tip: 'For destructive confirmations, focus "Cancel" or the dialog heading first.'
          },
          {
            id: 'mod-3',
            title: 'Trap Tab / Shift+Tab and handle Escape',
            instruction: 'Cycle Tab from the last focusable element back to the first (and vice-versa on Shift+Tab), prevent background scrolling, and close on Escape unless saving is locked.',
            snippet: 'if (e.key === "Escape") closeModal();\n// Tab on last -> first.focus(); Shift+Tab on first -> last.focus();',
            pitfall: 'Letting users tab into background links obscured by the dimmed backdrop.',
            tip: 'Use native `inert` on the background app wrapper when supported.'
          },
          {
            id: 'mod-4',
            title: 'Restore focus cleanly on close',
            instruction: 'Close the modal, re-enable body scrolling, and return keyboard focus directly to the trigger element that opened it.',
            snippet: 'modal.hidden = true;\nif (lastTrigger && typeof lastTrigger.focus === "function") lastTrigger.focus();',
            pitfall: 'Destroying focus leaves keyboard users starting over at the top navigation bar.',
            tip: 'Confirm dirty forms before dismissing via backdrop click.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'When a user closes a modal dialog with Escape or the Close button, where must keyboard focus go immediately?',
          options: [
            'Back to the element that triggered opening the modal',
            'To document.body (no active element)',
            'To the footer copyright link',
            'To the browser address bar'
          ],
          correctIndex: 0,
          hint: 'Users need to continue right where they left off in the page.',
          explanation: 'Restoring focus to the saved trigger element preserves orientation and prevents keyboard/screen-reader users from having to tab through the entire page again.'
        }
      },
      aiPlaybook: {
        role: 'Interaction Design & A11y Specification Agent',
        objective: 'Produce a complete, unambiguous modal dialog interaction spec covering ARIA attributes, open/close focus transitions, keyboard trap rules, and safe dismissal.',
        inputs: [
          { name: 'dialogType', type: 'string', required: true, description: 'info, form, or destructive_confirm.' },
          { name: 'hasUnsavedChangesCheck', type: 'boolean', required: false, description: 'Whether accidental dismiss should prompt.' }
        ],
        outputs: [
          { name: 'ariaSpec', type: 'object', description: 'role, aria-modal, aria-labelledby, aria-describedby.' },
          { name: 'focusLifecycle', type: 'object', description: 'initialFocus, trapRules, restoreTarget.' },
          { name: 'dismissRules', type: 'array', description: 'Escape, close button, and backdrop behavior.' },
          { name: 'acceptanceTests', type: 'array', description: 'Manual and automated keyboard checks.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Select role="dialog" (or "alertdialog" for destructive_confirm) and bind aria-labelledby.',
            toolHint: 'WAI-ARIA dialog pattern',
            verification: 'Accessible name matches visible heading exactly.',
            fallback: 'Warn if no visible heading exists.'
          },
          {
            step: 2,
            action: 'Specify safe initial focus target based on dialogType.',
            toolHint: 'Focus policy',
            verification: 'Destructive dialogs never auto-focus the destructive action.',
            fallback: 'Focus dialog heading (tabindex="-1") when dialog starts with long prose.'
          },
          {
            step: 3,
            action: 'Define Tab / Shift+Tab cycling, inert background, and Escape handling.',
            toolHint: 'Keyboard contract',
            verification: 'Focus cannot escape dialog while open.',
            fallback: 'Handle dynamic DOM changes inside modal by querying focusables at keypress time.'
          },
          {
            step: 4,
            action: 'Specify trigger-focus restoration and dirty-form guard on backdrop clicks.',
            toolHint: 'State cleanup',
            verification: 'Focus returns to trigger (or sensible fallback if trigger was deleted).',
            fallback: 'Focus nearest container heading if the original trigger no longer exists in DOM.'
          }
        ],
        guardrails: [
          'Never trap keyboard users permanently without an Escape or Close path.',
          'Never auto-focus irreversible delete actions.',
          'Restore background scroll lock cleanly on unmount or close.'
        ],
        antiPatterns: [
          'Missing focus restoration after close.',
          'Dismissing complex dirty forms silently on accidental outside click.',
          'Omitting aria-modal or leaving background buttons tabbable.'
        ],
        fewShotExample: {
          input: 'dialogType="destructive_confirm", hasUnsavedChangesCheck=false',
          reasoning: 'Destructive delete needs role="alertdialog", focus on Cancel button initially, Tab cycling between Cancel/Delete, Escape cancels, and focus returns to Delete Trigger.',
          output: 'role="alertdialog"; initialFocus="Cancel"; dismissRules=["Escape cancels", "Backdrop cancels", "Close button cancels"]; restoreTarget="opening trigger".'
        },
        evaluationRubric: [
          'ARIA role and label references follow WAI-ARIA Authoring Practices.',
          'Initial focus is safe for dialog type.',
          'Tab trap, Escape handling, and scroll lock are defined.',
          'Focus restoration includes deleted-trigger fallback.'
        ]
      }
    },

    /* ======================================================================
       SOCIAL MEDIA (4 Lessons)
       ====================================================================== */
    {
      id: 'social-content-calendar-system',
      title: 'Build a Multi-Platform Content Calendar & Repurposing Workflow',
      subject: 'social-media',
      subcategory: 'Content Strategy & Calendars',
      difficulty: 'Beginner',
      estimatedMinutes: 15,
      tags: ['social-media', 'content-calendar', 'repurposing', 'strategy'],
      summary: 'Turn one core pillar asset into a week of platform-native posts using repeatable pillars, batching blocks, and lightweight review gates.',
      prerequisites: ['Defined target audience and primary social channels', 'One recurring source topic or product focus'],
      learningOutcomes: [
        'Balance 3–4 repeatable content pillars instead of improvising daily.',
        'Adapt a single pillar asset into platform-native derivatives (1-to-N repurposing).',
        'Track drafts, approvals, publish times, and asset links cleanly in one calendar.'
      ],
      humanGuide: {
        context: 'Posting whatever comes to mind each morning burns out creators and produces uneven quality. A structured pillar-and-repurposing calendar gives you consistency across platforms in half the time.',
        steps: [
          {
            id: 'smcal-1',
            title: 'Define 3–4 repeatable content pillars',
            instruction: 'Assign every post to one clear pillar (for example: Educate, Proof/Case Study, Behind the Scenes, Product/CTA) and set a weekly mix ratio such as 40% Educate, 30% Proof, 20% Community, 10% Promo.',
            snippet: 'Weekly mix (5 posts):\nMon: Educate | Tue: Proof | Wed: Community | Thu: Educate | Fri: Product/CTA',
            pitfall: 'Running 80%+ promotional posts trains followers to mute or ignore your feed.',
            tip: 'Tie each pillar to one primary metric (saves for Educate, replies for Community, clicks for Promo).'
          },
          {
            id: 'smcal-2',
            title: 'Apply the 1-to-N repurposing cascade',
            instruction: 'Start with one deep pillar piece per week (blog post, tutorial video, demo, or changelog) and slice it into distinct native formats rather than copy-pasting the same blurb everywhere.',
            snippet: '1 Pillar Asset ->\n• 1 Short-form video clip (30–60s)\n• 1 Swipe carousel (5–7 slides)\n• 2 Standalone text takeaways\n• 1 Question post for replies',
            pitfall: 'Cross-posting identical copy with platform-mismatched aspect ratios or dead links kills reach.',
            tip: 'Schedule derivatives across 5–10 days so one insight drives compounding touches without spamming.'
          },
          {
            id: 'smcal-3',
            title: 'Batch drafting, design, and review in one block',
            instruction: 'Track each calendar row with Status (Idea -> Draft -> Review -> Scheduled -> Published), Channel, Pillar, Hook, Asset URL, Alt Text, and Publish Timestamp (UTC/local).',
            snippet: 'Required fields: date | channel | pillar | format | hook | cta | alt_text | status | owner',
            pitfall: 'Skipping alt text, caption proofing, or mobile crop checks until 2 minutes before posting.',
            tip: 'Keep a 1-week buffer of evergreen posts ready to cover busy weeks or news pauses.'
          },
          {
            id: 'smcal-4',
            title: 'Review performance weekly and recycle top winners',
            instruction: 'Mark the top 10–20% performers by pillar-aligned metric and schedule updated remixes 60–90 days later for new followers who missed them.',
            snippet: 'Keep: high saves/shares/replies -> Rewrite hook & visual angle -> Re-queue in 8 weeks.',
            pitfall: 'Deleting underperforming experiments before logging what hook or format failed.',
            tip: 'Change only one variable (hook, format, or posting window) when testing.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Which approach best implements a 1-to-N repurposing workflow across multiple social platforms?',
          options: [
            'Break one pillar asset into distinct native formats (clip, carousel, text post, question) adapted to each platform',
            'Paste the exact same paragraph and raw video crop to every platform at the same minute',
            'Publish five unrelated topics daily with no content pillars',
            'Only post promotional discount links all week'
          ],
          correctIndex: 0,
          hint: 'Repurposing saves effort while respecting how audiences consume each channel differently.',
          explanation: '1-to-N repurposing extracts multiple focused angles from one strong pillar piece and formats each natively for its platform, improving quality and reach without multiplying research time.'
        }
      },
      aiPlaybook: {
        role: 'Social Content Strategist & Editorial Calendar Agent',
        objective: 'Convert one source pillar asset and brand voice notes into a structured multi-platform content calendar with native hooks, alt text, CTAs, and staggered scheduling.',
        inputs: [
          { name: 'pillarAsset', type: 'string', required: true, description: 'Source article, demo transcript, changelog, or key takeaway.' },
          { name: 'channels', type: 'array', required: true, description: 'Target platforms (e.g., LinkedIn, Instagram, YouTube Shorts, X, TikTok).' },
          { name: 'weekStart', type: 'string', required: false, description: 'ISO date (YYYY-MM-DD) for schedule start.' }
        ],
        outputs: [
          { name: 'calendarRows', type: 'array', description: 'Structured post rows with date, channel, pillar, format, hook, body, altText, cta, and status.' },
          { name: 'pillarMix', type: 'object', description: 'Percentage breakdown across Educate, Proof, Community, and Promo.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Extract 4–6 distinct standalone angles from pillarAsset without fabricating facts.',
            toolHint: 'Angle extraction',
            verification: 'Each angle delivers value even if the reader never sees the other posts.',
            fallback: 'Request additional metrics or examples if source material is too thin.'
          },
          {
            step: 2,
            action: 'Assign each angle to a content pillar and target native format per channel.',
            toolHint: 'Channel formatter',
            verification: 'Promotional posts stay <= 20% of the total batch unless explicitly requested.',
            fallback: 'Respect platform character caps, aspect ratios, and link conventions.'
          },
          {
            step: 3,
            action: 'Draft hook, concise body, single clear CTA, and descriptive image/video alt text for every row.',
            toolHint: 'Copy & a11y generator',
            verification: 'Zero unverified claims, placeholder links, or missing alt text.',
            fallback: 'Mark any missing product/campaign URL as [LINK_REQUIRED].'
          },
          {
            step: 4,
            action: 'Stagger publish dates across the week and output review-ready calendar status=DRAFT.',
            toolHint: 'Schedule spreader',
            verification: 'No channel receives duplicate near-identical copy on the same day.',
            fallback: 'Include an evergreen pause note for emergency news events.'
          }
        ],
        guardrails: [
          'Never invent customer testimonials, statistics, or product capabilities not present in pillarAsset.',
          'Always include alt text notes for visual/video posts.',
          'Default generated rows to status=DRAFT for human review before publishing.'
        ],
        antiPatterns: [
          'Copy-pasting identical text across LinkedIn, X, TikTok, and Instagram.',
          'Stuffing posts with 20 irrelevant hashtags or multiple competing CTAs.',
          'Scheduling 100% self-promotional posts with zero educational value.'
        ],
        fewShotExample: {
          input: 'pillarAsset="Blog post: Cutting CI build times from 12m to 3m via caching", channels=["LinkedIn","YouTube Shorts","X"]',
          reasoning: 'One engineering story yields a LinkedIn before/after breakdown (Proof), a 45s Shorts walkthrough (Educate), and an X checklist + question (Community).',
          output: '3 staggered rows across Mon/Wed/Fri with distinct hooks, native lengths, descriptive altText, single CTA, and status="DRAFT".'
        },
        evaluationRubric: [
          'Balanced pillar ratio avoiding excessive promo.',
          'Each channel gets genuinely native format and length.',
          'Zero fabricated claims or missing alt text.',
          'Staggered schedule with review-ready DRAFT status.'
        ]
      }
    },
    {
      id: 'social-shortform-hook-retention',
      title: 'Engineer High-Retention Short-Form Video Hooks & Scripts',
      subject: 'social-media',
      subcategory: 'Short-Form Video & Hooks',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['short-form', 'video', 'hooks', 'retention', 'scripting'],
      summary: 'Structure 15–60 second videos with a sharp 3-second hook, visual pacing beats, accessible captions, and data-driven retention diagnostics.',
      prerequisites: ['Basic short-form video editing (cuts, captions, aspect ratio)', 'Access to video retention curves'],
      learningOutcomes: [
        'Combine visual, verbal, and text-on-screen hooks inside the first 3 seconds.',
        'Maintain pacing with pattern changes and open loops without clickbait.',
        'Diagnose 3-second hold rate versus mid-video drop-offs accurately.'
      ],
      humanGuide: {
        context: 'Most viewers swipe away before second 3. Greeting the camera with "Hey guys, welcome back" wastes your highest-value frame. Open directly on tension, outcome, or visual proof.',
        steps: [
          {
            id: 'smhook-1',
            title: 'Win the first 3 seconds on three channels at once',
            instruction: 'Pair (1) immediate motion or final-result visual, (2) a crisp spoken claim or question under 12 words, and (3) readable center-safe on-screen hook text.',
            snippet: 'Weak: "Hey everyone, today I want to talk about CSS grids."\nStrong: "This one CSS line stops responsive cards from breaking." (+ split-screen fix)',
            pitfall: 'Starting with a logo bumper, slow fade-in, or throat-clearing intro.',
            tip: 'Keep all hook text inside the central 9:16 safe zone so platform UI buttons never cover words.'
          },
          {
            id: 'smhook-2',
            title: 'Open a loop and pay it off with tight pacing beats',
            instruction: 'State what the viewer gets by the end, then introduce a visual or narrative change every 3–5 seconds (B-roll, zoom cut, diagram, or demo step) to keep comprehension effortless.',
            snippet: 'Structure (30–45s):\n0–3s Hook | 3–10s Problem/Stakes | 10–35s 3 Fast Beats | 35–42s Proof + Single CTA',
            pitfall: 'Using clickbait hooks that never actually answer the promise in the video.',
            tip: 'Cut every pause, filler word, and repeated setup line during your rough cut.'
          },
          {
            id: 'smhook-3',
            title: 'Add high-contrast, accurate captions',
            instruction: 'Most feeds start muted. Burn in or attach properly timed captions (max 2 short lines per frame) with strong contrast and verified technical terms/names.',
            snippet: 'Caption check: <= 32 chars/line | >= 4.5:1 contrast | clear of bottom caption & right icon stack',
            pitfall: 'Relying on unedited auto-captions that misspell product names, formulas, or commands.',
            tip: 'Highlight 1–2 key words subtly without flashing every syllable aggressively.'
          },
          {
            id: 'smhook-4',
            title: 'Diagnose retention curves by drop-off point',
            instruction: 'Separate hook failures from body failures: low 3s-hold means rework the opening frame/line; strong 3s-hold with a sharp cliff at 5–10s means a slow bridge or unmet hook promise.',
            snippet: 'Low 3s hold -> fix hook | Steep 5–10s cliff -> cut setup & deliver faster | Flat tail -> strengthen CTA/loop',
            pitfall: 'Re-shooting the entire body when analytics clearly show the drop happened at second 1.5.',
            tip: 'Test 2 alternate openings against the same core video body to isolate hook lift.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Analytics show 78% of viewers stay past second 3 (strong hold), but retention collapses from 78% to 25% between seconds 4 and 8. What is the best fix?',
          options: [
            'Cut the slow bridge/filler after the hook and deliver the promised payoff or first value beat immediately at second 4',
            'Add a longer 6-second animated brand intro logo before the hook',
            'Make the video twice as long with extra backstory',
            'Remove captions so viewers focus harder on the audio'
          ],
          correctIndex: 0,
          hint: 'The hook earned attention — the viewer left right after deciding the setup was dragging or misleading.',
          explanation: 'A high 3s-hold followed by a sharp 4–8s cliff signals a weak transition or slow preamble after the hook. Delivering immediate forward motion and proof keeps viewers past the cliff.'
        }
      },
      aiPlaybook: {
        role: 'Short-Form Video Scriptwriter & Retention Analyst Agent',
        objective: 'Write tight, safe-zone-aware 15–60s video scripts with 3-channel hooks, pacing beats, accurate caption cues, and retention diagnostics.',
        inputs: [
          { name: 'topic', type: 'string', required: true, description: 'Core concept, demo, or story to teach.' },
          { name: 'durationSeconds', type: 'integer', required: false, description: 'Target runtime (15–90; default 45).' },
          { name: 'retentionData', type: 'object', required: false, description: 'Optional hold rates (3s, 5s, 10s, completion) for diagnosis.' }
        ],
        outputs: [
          { name: 'hookVariants', type: 'array', description: '3 distinct non-clickbait hooks pairing visual, spoken, and on-screen text.' },
          { name: 'timedBeats', type: 'array', description: 'Second-by-second script with visual cue, voiceover, and caption text.' },
          { name: 'retentionDiagnosis', type: 'string', description: 'Targeted edit recommendation if retentionData was provided.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Draft 3 distinct hook variants (outcome-first, mistake-to-avoid, quick-proof) under 12 spoken words each.',
            toolHint: 'Hook matrix',
            verification: 'Zero generic greetings ("Hey guys") and exact promise alignment with video payoff.',
            fallback: 'Flag claims that need visual proof on frame 1.'
          },
          {
            step: 2,
            action: 'Build timed script beats spaced every 3–5 seconds matching ~2.5 spoken words/second.',
            toolHint: 'WPM pacing math',
            verification: 'Word count fits target duration without rushed delivery.',
            fallback: 'Trim secondary tangents rather than speeding past readable pacing.'
          },
          {
            step: 3,
            action: 'Generate caption-safe overlays and verify technical terminology spelling.',
            toolHint: 'Safe-zone captioner',
            verification: 'Lines <= 32 chars; explicit safe-zone clearance noted.',
            fallback: 'Spell out tricky acronyms phonetically for voiceover clarity.'
          },
          {
            step: 4,
            action: 'If retentionData is given, pinpoint the steepest drop-off segment and recommend one concrete edit.',
            toolHint: 'Retention curve classifier',
            verification: 'Separates hook problem (0–3s), bridge problem (4–10s), and mid/tail problem.',
            fallback: 'Propose an A/B hook re-test when no metrics exist yet.'
          }
        ],
        guardrails: [
          'Never write deceptive clickbait hooks that the video fails to pay off.',
          'Always include caption text and safe-zone guidance for accessibility.',
          'Match spoken word count realistically to durationSeconds.'
        ],
        antiPatterns: [
          'Starting scripts with logos, intros, or "welcome back" fluff.',
          'Writing 220 words for a 30-second video.',
          'Overloading viewers with multiple unrelated CTAs at the end.'
        ],
        fewShotExample: {
          input: 'topic="Fix stale async UI overwrites with AbortController", durationSeconds=30',
          reasoning: '30s ≈ 70–80 words. Hook on the visual bug immediately, contrast bad vs guarded code, close with 1 clear save/try CTA.',
          output: '0–3s [Visual: search box flickers wrong result] "Your fast search box is showing old results." | 3–10s Why request 1 beats request 2 | 10–25s Add AbortController + seq ID | 25–30s Show clean fix + "Save this snippet."'
        },
        evaluationRubric: [
          'Provides 3-channel hooks (visual, spoken, text) under 12 words.',
          'Total spoken script fits realistic WPM for target duration.',
          'Captions and 9:16 safe-zone placement addressed.',
          'Retention diagnosis isolates hook vs bridge vs body accurately.'
        ]
      }
    },
    {
      id: 'social-utm-analytics-audit',
      title: 'Track Campaign ROI with UTM Taxonomy & Funnel Attribution',
      subject: 'social-media',
      subcategory: 'Analytics & Attribution',
      difficulty: 'Intermediate',
      estimatedMinutes: 20,
      tags: ['utm', 'analytics', 'attribution', 'roi', 'social-media'],
      summary: 'Standardize lowercase UTM parameters, protect session attribution integrity, and separate vanity impressions from real down-funnel conversions.',
      prerequisites: ['Basic web analytics (GA4, Plausible, or similar)', 'Familiarity with URL query strings'],
      learningOutcomes: [
        'Build clean, collision-free `utm_source`, `utm_medium`, `utm_campaign`, and `utm_content` URLs.',
        'Prevent self-referral and overwritten-attribution bugs caused by internal UTM links.',
        'Report full-funnel KPIs linking reach -> CTR -> qualified conversions.'
      ],
      humanGuide: {
        context: 'If one teammate writes `utm_source=LinkedIn`, another writes `linkedin`, and a third writes `li`, your analytics splits one channel into three messy buckets — hiding what actually works.',
        steps: [
          {
            id: 'smutm-1',
            title: 'Lock a strict lowercase UTM taxonomy',
            instruction: 'Use lowercase, hyphen-separated tokens with zero spaces. Define canonical values for source (platform), medium (organic_social / paid_social), campaign (initiative), and content (creative variant).',
            snippet: 'https://carn.si/apps/education/?utm_source=linkedin&utm_medium=organic_social&utm_campaign=launch_q4&utm_content=carousel_v2',
            pitfall: 'Mixing `LinkedIn`, `linkedin.com`, and `li` fractures channel reports permanently.',
            tip: 'Keep a shared lookup sheet (or generator script) so every team member picks from approved enums.'
          },
          {
            id: 'smutm-2',
            title: 'Never put UTM parameters on internal links',
            instruction: 'Only tag inbound external links coming from social posts, bios, newsletters, or ads. Internal navigation links with UTMs overwrite the visitor’s true original acquisition source.',
            snippet: 'Good: Bio link -> ?utm_source=instagram&utm_medium=organic_social\nBad:  Homepage hero button -> ?utm_source=homepage',
            pitfall: 'Tagging internal banners erases the real social campaign that brought the visitor to your site.',
            tip: 'Use clean relative paths or internal click events (`data-promo`) for on-site tracking instead.'
          },
          {
            id: 'smutm-3',
            title: 'Map each metric to its funnel stage',
            instruction: 'Separate top-of-funnel attention (impressions, reach, saves) from mid-funnel intent (CTR, landing-page engaged time) and bottom-funnel outcome (signups, demo requests, revenue).',
            snippet: 'Funnel: Reach -> Clicks (CTR) -> Engaged Sessions -> Conversions (CVR) -> Cost/Value',
            pitfall: 'Celebrating 100k viral impressions that drove zero qualified clicks or conversions.',
            tip: 'Compare campaigns on conversion rate and cost-per-qualified-action, not raw likes alone.'
          },
          {
            id: 'smutm-4',
            title: 'Verify tags and document dark-social blind spots',
            instruction: 'Click-test every tagged link before publishing (checking redirects don’t strip query strings) and note that direct/DM shares appear as "Direct" traffic ("dark social").',
            snippet: 'Test: curl -sI "https://short.link/xyz" | grep -i location  # verify utm_* survives redirects',
            pitfall: 'Assuming "Direct" traffic means social had zero impact when links are shared in Slack/Discord/DMs.',
            tip: 'Add an optional "How did you hear about us?" field on conversion forms to catch dark social.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'Why should you NEVER add UTM parameters to internal navigation links inside your own website?',
          options: [
            'Clicking an internal UTM link overwrites the visitor’s true original acquisition source and corrupts campaign attribution',
            'Browsers block any URL containing a question mark on HTTPS pages',
            'UTM parameters make CSS stylesheets fail to load',
            'Search engines immediately delete pages that contain query strings'
          ],
          correctIndex: 0,
          hint: 'Think about what analytics records when a visitor arrives from LinkedIn and then clicks an internal hero banner tagged `utm_source=banner`.',
          explanation: 'Analytics treats a new UTM parameter as a fresh campaign attribution (often starting a new session), wiping out the original social channel that actually acquired the user.'
        }
      },
      aiPlaybook: {
        role: 'Marketing Analytics & Attribution Audit Agent',
        objective: 'Generate validated lowercase UTM URLs, audit existing tracking links for taxonomy drift or internal-link mistakes, and summarize funnel ROI cleanly.',
        inputs: [
          { name: 'baseUrl', type: 'string', required: true, description: 'Destination HTTPS URL (external entry page).' },
          { name: 'source', type: 'string', required: true, description: 'Platform identifier (e.g., linkedin, youtube, instagram, x).' },
          { name: 'medium', type: 'string', required: true, description: 'Channel medium (organic_social, paid_social, creator_partner).' },
          { name: 'campaign', type: 'string', required: true, description: 'Initiative slug (e.g., q4_launch).' },
          { name: 'content', type: 'string', required: false, description: 'Optional creative/hook identifier.' }
        ],
        outputs: [
          { name: 'taggedUrl', type: 'string', description: 'Normalized URL with validated lowercase UTM query parameters.' },
          { name: 'warnings', type: 'array', description: 'Flagged PII, case drift, spaces, or internal-link risks.' },
          { name: 'funnelSummary', type: 'object', description: 'CTR, CVR, and attribution caveats if metrics are provided.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Validate baseUrl is a safe HTTPS URL and preserve existing non-UTM query params and #fragment.',
            toolHint: 'URL parser',
            verification: 'Valid origin; fragment stays at the very end after query string.',
            fallback: 'Reject javascript: or malformed URLs immediately.'
          },
          {
            step: 2,
            action: 'Normalize all UTM values to lowercase snake/kebab case with no spaces or PII.',
            toolHint: 'Slug sanitizer',
            verification: 'No email addresses, phone numbers, names, or uppercase drift remain.',
            fallback: 'Warn user if original values required normalization.'
          },
          {
            step: 3,
            action: 'Confirm link is for external inbound placement, never internal site navigation.',
            toolHint: 'Placement check',
            verification: 'Internal-link use triggers explicit attribution-loss warning.',
            fallback: 'Suggest internal click event tracking instead of UTMs.'
          },
          {
            step: 4,
            action: 'Verify query preservation across redirects and compute funnel ratios when metrics are supplied.',
            toolHint: 'CTR = clicks/impressions, CVR = conv/clicks',
            verification: 'Zero divide-by-zero errors; dark-social caveat included when Direct is high.',
            fallback: 'Output tracking checklist if live redirect check is unavailable.'
          }
        ],
        guardrails: [
          'Never embed PII (emails, usernames, phone numbers) inside UTM parameters.',
          'Never recommend UTMs on internal links.',
          'Preserve URL #hash fragments after the query string.'
        ],
        antiPatterns: [
          'Inconsistent casing (LinkedIn vs linkedin).',
          'Reporting impressions alone as campaign ROI.',
          'Placing UTM parameters after a #hash where servers/tools miss them.'
        ],
        fewShotExample: {
          input: 'baseUrl="https://carn.si/apps/education/#top", source="LinkedIn", medium="Organic Social", campaign="Edu Launch"',
          reasoning: 'Lowercase & sanitize spaces to underscores, insert query params BEFORE #top fragment.',
          output: 'taggedUrl="https://carn.si/apps/education/?utm_source=linkedin&utm_medium=organic_social&utm_campaign=edu_launch#top"; warnings=["Normalized uppercase/spaces"].'
        },
        evaluationRubric: [
          'Lowercase, space-free, PII-free UTM parameters.',
          'Query params inserted cleanly before any #hash fragment.',
          'Explicitly warns against internal-link UTM tagging.',
          'Separates vanity reach metrics from CTR and conversions.'
        ]
      }
    },
    {
      id: 'social-community-crisis-playbook',
      title: 'Run Community Moderation & Social Crisis Response',
      subject: 'social-media',
      subcategory: 'Community & Brand Safety',
      difficulty: 'Advanced',
      estimatedMinutes: 25,
      tags: ['community', 'moderation', 'crisis-response', 'brand-safety'],
      summary: 'Triage comments accurately across spam, valid support issues, and breaking crises; pause tone-deaf scheduled posts; and respond transparently without escalating conflict.',
      prerequisites: ['Access to social inbox / moderation queue', 'Defined escalation contacts (Support, Engineering, Legal/PR)'],
      learningOutcomes: [
        'Classify incoming comments into Tier 1 (Routine/Spam), Tier 2 (Valid Support), and Tier 3 (Crisis/Security).',
        'Halt scheduled promotional queues immediately when an incident or sensitive event hits.',
        'Draft calm, factual holding statements and close the loop after resolution.'
      ],
      humanGuide: {
        context: 'During an outage or viral complaint, a cheerful pre-scheduled promo post makes your brand look completely out of touch, while deleting valid criticism pours gasoline on the fire.',
        steps: [
          {
            id: 'smcr-1',
            title: 'Classify every message into a 3-tier triage matrix',
            instruction: 'Separate (1) spam/phishing/harassment (remove or block per policy), (2) legitimate user frustration or bug reports (empathize + move details to DM/ticket), and (3) security, legal, or widespread outage signals (escalate immediately).',
            snippet: 'T1: Spam/abuse -> hide/remove per rules\nT2: Product issue -> acknowledge publicly + private ticket\nT3: Outage/security/PR -> escalate to IC/PR in <10m',
            pitfall: 'Deleting polite negative feedback or bug reports looks like a cover-up and triggers screenshots.',
            tip: 'Never request passwords, tokens, or private payment info in public replies or casual DMs.'
          },
          {
            id: 'smcr-2',
            title: 'Pause scheduled posts immediately on Tier 3 crises',
            instruction: 'Freeze all automated publishing queues (especially humor, launches, or discount promos) until the incident commander or comms lead gives the all-clear.',
            snippet: 'Crisis action #1: Pause scheduler -> Verify facts with Engineering/Comms -> Post holding statement.',
            pitfall: 'Forgetting a queued promo on a secondary channel (e.g., Threads, Shorts, or email) mid-outage.',
            tip: 'Maintain one single checklist listing every connected publishing tool and scheduler.'
          },
          {
            id: 'smcr-3',
            title: 'Publish a concise, factual, defensive-free holding statement',
            instruction: 'Acknowledge the issue plainly, share only verified facts, state what you are doing right now, link the status page if applicable, and give a specific next-update time.',
            snippet: 'Template: "We’re aware of [issue] affecting [scope]. Our team is actively investigating and will post the next update by [HH:MM UTC] at [status URL]."',
            pitfall: 'Speculating on root cause, blaming vendors/users, or arguing with angry commenters.',
            tip: 'Tone rule: calm, accountable, short sentences — zero jokes or sarcasm during active incidents.'
          },
          {
            id: 'smcr-4',
            title: 'Close the loop and audit community sentiment post-crisis',
            instruction: 'Post a clear resolution notice once recovery is confirmed, reply to open affected threads, and log recurring product confusion as feedback for Product/Support.',
            snippet: 'Post-crisis review: response time | sentiment shift | top repeated questions | FAQ updates needed',
            pitfall: 'Going silent after things quietly come back online.',
            tip: 'Turn the top 3 recurring crisis questions into a pinned FAQ or help doc.'
          }
        ],
        practice: {
          type: 'choice',
          prompt: 'A major production outage breaks and hundreds of users are posting on social media. What is the FIRST operational step the social/community team should take?',
          options: [
            'Pause all scheduled promotional posts, escalate to the incident lead, and prepare a verified factual holding statement',
            'Delete all negative comments so the brand feed stays positive',
            'Guess the technical root cause publicly to respond within 30 seconds',
            'Leave automated launch memes running so engagement stays high'
          ],
          correctIndex: 0,
          hint: 'Think about preventing tone-deaf posts and avoiding unverified speculation before speaking.',
          explanation: 'Freezing scheduled posts immediately prevents embarrassing promo collisions, while escalating for verified facts enables a calm, accurate holding statement that builds trust instead of fueling backlash.'
        }
      },
      aiPlaybook: {
        role: 'Community Moderation & Crisis Communications Agent',
        objective: 'Triage incoming social mentions by risk tier, recommend immediate scheduler holds during Tier 3 incidents, and draft factual, de-escalating public responses for human approval.',
        inputs: [
          { name: 'mentions', type: 'array', required: true, description: 'Batch of incoming comments/mentions with timestamps and channel.' },
          { name: 'verifiedFacts', type: 'string', required: false, description: 'Approved factual status from Engineering/Support/PR.' },
          { name: 'statusUrl', type: 'string', required: false, description: 'Official status page or support ticket URL.' }
        ],
        outputs: [
          { name: 'triageQueue', type: 'array', description: 'Mentions tagged T1_SPAM, T2_SUPPORT, or T3_CRISIS with recommended action.' },
          { name: 'pauseSchedulers', type: 'boolean', description: 'Whether all automated publishing queues must be paused immediately.' },
          { name: 'draftResponses', type: 'array', description: 'Calm, factual replies flagged NEEDS_HUMAN_APPROVAL.' }
        ],
        procedure: [
          {
            step: 1,
            action: 'Classify each mention into T1_SPAM, T2_SUPPORT, or T3_CRISIS (outage, security, safety, viral PR).',
            toolHint: 'Risk classifier',
            verification: 'Valid criticism is never misclassified as spam for deletion.',
            fallback: 'Escalate ambiguous high-reach posts to T3_CRISIS for human review.'
          },
          {
            step: 2,
            action: 'If any T3_CRISIS signal is present, set pauseSchedulers=true and flag escalation roles immediately.',
            toolHint: 'Crisis threshold check',
            verification: 'Includes list of channels/schedulers to pause.',
            fallback: 'Notify human on-call before sending any external message.'
          },
          {
            step: 3,
            action: 'Draft concise public holding statement using ONLY verifiedFacts plus next-update time.',
            toolHint: 'Fact-grounded templating',
            verification: 'Zero speculation, blame, sarcasm, or unapproved legal admissions.',
            fallback: 'Use neutral "investigating" phrasing when facts are still pending.'
          },
          {
            step: 4,
            action: 'Draft per-thread T2 support replies directing sensitive details to private official channels.',
            toolHint: 'Safe de-escalation',
            verification: 'Never asks for secrets/passwords/payment numbers publicly or in DM.',
            fallback: 'Tag every draft NEEDS_HUMAN_APPROVAL — never auto-post crisis replies.'
          }
        ],
        guardrails: [
          'Never auto-publish crisis or legal-adjacent responses without explicit human approval.',
          'Never recommend deleting legitimate critical feedback or bug reports.',
          'Never invent ETAs, compensation promises, or root-cause explanations.'
        ],
        antiPatterns: [
          'Leaving scheduled jokes or promos running during a service outage.',
          'Arguing defensively with frustrated customers in public threads.',
          'Collecting sensitive account credentials over social DMs.'
        ],
        fewShotExample: {
          input: 'mentions=["Login 500 error for everyone!", "Same here, app dead", "Free crypto link!!"], verifiedFacts="Investigating auth outage; next update 18:30 UTC"',
          reasoning: 'Two independent outage reports indicate T3_CRISIS; one is T1_SPAM. Pause schedulers, remove spam, draft factual holding statement.',
          output: 'pauseSchedulers=true; T1_SPAM=1 (remove); T3_CRISIS=2 (escalate); draft="We’re aware of an issue affecting login and are actively investigating. Next update by 18:30 UTC." [NEEDS_HUMAN_APPROVAL]'
        },
        evaluationRubric: [
          'Distinguishes spam/abuse from valid criticism accurately.',
          'Triggers scheduler pause on Tier 3 signals.',
          'Uses only verified facts with zero speculation or defensiveness.',
          'Marks all external crisis drafts for human approval.'
        ]
      }
    }
  ];

  return Object.freeze({
    SUBJECT_IDS,
    SUBJECTS,
    LESSONS: Object.freeze(LESSONS)
  });
});
