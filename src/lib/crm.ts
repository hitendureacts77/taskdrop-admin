import 'server-only';
/** CRM reads, split by area (task 2.29). This file keeps the old import path. */
export { PLATFORMS, parseCriteria, criteriaToQuery, describeCriteria, hasFilters } from './crm/criteria';
export type { Criteria, Platform } from './crm/criteria';
export { getTags, getTagsFor, getSuspendedAmong, idsWithTag, idsSuspended } from './crm/tags';
export type { Tag, TagWithCount } from './crm/tags';
export { getPersonCrm, getTimeline } from './crm/person';
export type { Note, Suspension, SentMessage, PersonCrm, TimelineEvent } from './crm/person';
export { countMatching, getMembers } from './crm/members';
export type { MemberRow } from './crm/members';
export { isOldWalletSegment, getSegments, getFollowUps, isTestBroadcast, getBroadcasts, getCrmOverview } from './crm/segments';
export type { Segment, FollowUp, Broadcast, CrmOverview } from './crm/segments';
export { getAudiences, exportCsv, idsForCriteria } from './crm/audience';
export type { Audience } from './crm/audience';
