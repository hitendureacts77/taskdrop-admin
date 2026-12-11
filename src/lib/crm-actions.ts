/** CRM writes, split by area (task 2.29). Each area file is a "use server" module; this file keeps the old import path. */
export { addNote, updateNote, deleteNote } from './crm-actions/notes';
export { assignTag, removeTag, deleteTag } from './crm-actions/tags';
export { suspendUser, unsuspendUser, fixBirthDate, deleteAccount } from './crm-actions/accounts';
export { saveSegment, deleteSegment, sendBroadcast, assignOwners } from './crm-actions/segments';
