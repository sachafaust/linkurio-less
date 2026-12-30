// What the properties of a node say about security. The field names are those of Cartography (data/schemas/cartography.json) and of Wiz.
// Everything here is pure and answers null when the data says nothing, so that a skill can tell "no" from "not known".
export { exposure, owners } from './lens.js';

const text = v => (v == null ? '' : String(v)), propsOf = n => n?.props || {}, words = n => [n?.category, ...(n?.labels || [])].filter(Boolean);
const is = re => n => words(n).some(w => re.test(w));
/** A user, a role, a group, a service account: somebody who can do something. */
export const isIdentity = is(/(User|UserAccount|Principal|Role|ServiceAccount|Group(?<!SecurityGroup|TargetGroup|SubnetGroup|LogGroup|ScalingGroup|ParameterGroup)|ServicePrincipal|HUMAN|USER_ACCOUNT|SERVICE_ACCOUNT)$/i);
/** A key, a secret, a certificate. */
export const isKey = is(/(AccessKey|APIKey|Secret|SecretVersion|KeyPair|Credential|Certificate|Token|SSMParameter|SECRET|SECRET_INSTANCE|SECRET_DATA|ACCESS_KEY|ENCRYPTION_KEY)$/i);
/** Where data lives. */
export const isData = is(/(Bucket|Database|DBInstance|DBCluster|RDSInstance|RDSCluster|DynamoDBTable|RedshiftCluster|ElasticacheCluster|EBSVolume|EBSSnapshot|Snapshot|SQSQueue|EFS|EfsFileSystem|SQLDatabase|CosmosDB\w*|StorageAccount|ESDomain|BUCKET|DATABASE|DB_SERVER|DATA_STORE|DATA_RESOURCE|DATABASE_TABLE|VOLUME)$/i);
/** Something that runs code. */
export const isCompute = is(/(Instance|Function|Lambda|Container|ComputePod|KubernetesPod|ECSTask|ECSService|EKSCluster|KubernetesCluster|VirtualMachine|VIRTUAL_MACHINE|SERVERLESS|CONTAINER)$/i);
/** A finding: something that is wrong with something else. */
export const isFinding = is(/^(Risk|CVE|SecurityIssue|.*Finding|.*Vulnerability|.*Alert|ISSUE|VULNERABILITY)$/i);
/** The account, project or organisation that holds others. */
export const isHolder = is(/^(AWSAccount|GCPProject|AzureSubscription|Tenant|.*(Organization|(?<!Event|Topic)Subscription|Tenant|Realm|Workspace))$/i);

const LEVELS = [['critical', 4], ['high', 3], ['medium', 2], ['moderate', 2], ['low', 1], ['informational', 0], ['info', 0]];
/** 0 to 4, or null. */
export function severity(n) {
  const p = propsOf(n); for (const k of ['severity', '_ont_severity', 'severity_label', 'risk_severity', 'base_severity', '_ont_base_severity', 'vendorseverity']) { const v = p[k]; if (typeof v === 'number') return v >= 9 ? 4 : v >= 7 ? 3 : v >= 4 ? 2 : v > 0 ? 1 : 0; const hit = LEVELS.find(([w]) => w === text(v).toLowerCase()); if (hit) return hit[1]; }
  return null;
}
/** The name of the cause that several findings share: the CVE, the rule, or the title. A type that only repeats the kind of the node, as Wiz has it, names no cause. */
export function causeOf(n) { const p = propsOf(n); for (const k of ['cve_id', '_ont_cve_id', 'cveid', 'rule_id', 'rule', 'type', '_ont_title', 'title', 'name']) if (p[k] && !Array.isArray(p[k]) && text(p[k]) !== n.category) return text(p[k]); return n?.category || ''; }

/** A moment of any kind that a source writes, in ms, or null: ISO text, seconds or milliseconds. */
export function moment(v) { if (v == null || v === '' || v === 0) return null; if (typeof v === 'number' || /^\d{9,13}$/.test(text(v))) { const x = Number(v); return x > 1e11 ? x : x > 1e8 ? x * 1000 : null; } const s = text(v).replace(/(\.\d{3})\d+/, '$1'), t = Date.parse(/T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s) ? `${s}Z` : s) /* without a zone it is UTC: that is how the sources write it */; return Number.isFinite(t) ? t : null; }
const first = (p, keys) => { for (const k of keys) { const t = moment(p[k]); if (t !== null) return t; } return null; };
export const USED = ['_ont_last_used_at', 'lastuseddate_dt', 'lastuseddate', 'last_used_at', 'last_used', 'lastused', 'passwordlastused', '_ont_lastactivity', 'last_login', 'last_login_at', 'last_login_time', 'last_accessed_date', 'last_seen', 'last_recorded_pull_time', 'lastUsedAt', 'lastPasswordUse', 'lastLoginAt', 'lastSuccess'];
export const MADE = ['_ont_created_at', 'createdate_dt', 'createdate', 'create_date', 'created_at', 'createdat', 'created', 'creationdate', 'creation_date', 'creationtime', 'creation_time', 'create_time', 'created_date', 'created_timestamp', 'creation_timestamp', 'launchtime', 'date_create', 'creationDate', 'createdAt'];
/** When it was used last, and when it was made, in ms, or null when the data does not say. */
export const lastUsed = n => first(propsOf(n), USED), madeAt = n => first(propsOf(n), MADE);
/** The newest moment the canvas knows of. "Old" is counted from there: made-up and archived data is not old by itself. */
export function today(G) { let t = null; for (const n of G.nodes) for (const x of [lastUsed(n), madeAt(n)]) if (x !== null && x < Date.now() && (t === null || x > t)) t = x; return t ?? Date.now(); }

/** Whether something writes down what happens to it: true, false, or null when no field says so. */
export function logged(n) {
  const p = propsOf(n); let no = false; for (const k of ['logging_enabled', 'network_flow_logging_on', 'audit_logging', 'enable_access_logging', 'log_file_validation_enabled', 'cluster_logging', 'flow_logs_enabled', 'logging_target_bucket', 'is_logging_enabled', 'enable_access_logs', 'monitoring_enabled', 'loggingEnabled', 'flowLogsEnabled', 'deploymentCoverage_sensor_installed', 'cloudwatch_logs_log_group_arn']) { const v = p[k]; if (v === undefined || v === null) continue; if (v === false || /^(false|none|disabled|)$/i.test(text(v))) no = true; else return true; }
  if (/^enabled$/i.test(text(p.monitoringstate))) return true; if (/^disabled$/i.test(text(p.monitoringstate)) || /^none$/i.test(text(p.logging_service))) no = true; return no ? false : null;
}
/** A node that watches others: a detector, a trail, an agent, a log group. */
export const isWatcher = is(/(Detector|CloudTrail|Trail|LogGroup|LogMetricFilter|CloudWatch\w*|MetricAlarm|FlowLog|SecurityHub|CrowdstrikeHost|SentinelOneAgent|Sensor|InspectorFinding|GuardDutyFinding|CLOUD_LOG_CONFIGURATION|MONITOR_SERVICE)$/i);
/** Its name says it is for a short time. */
export const isTemp = n => { const p = propsOf(n); return /(^|[^a-z])(te?mp|test|old|backup|bak|copy|poc|demo|deprecated|unused|scratch|sandbox|delete)([^a-z]|$)/i.test([p.name, p._ont_name, p.id, p.title].map(text).join(' ')); };
/** It may do nearly everything: an administrator, or a role or policy that says so. */
export const isAdmin = n => { const p = propsOf(n); return p.is_admin === true || p.isadmin === true || p.is_site_admin === true || p.has_admin_privileges === true || p.riskFactor_has_admin_privileges === true || p.riskFactor_acts_as_principal_with_admin_privileges === true || !isFinding(n) && /(administrator|admin|owner|root|poweruser)/i.test([p.name, p._ont_name, p.arn, p.roleName].map(text).join(' ')); };
