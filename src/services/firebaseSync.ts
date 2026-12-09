import {
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  writeBatch,
  onSnapshot,
  Unsubscribe
} from 'firebase/firestore';
import { db, firebaseConfig, auth } from '../firebase.ts';
import { ActiveSessionRecord, BlockedBrowserRecord, Course, CourseExam, CourseExamAnswerKey, ExamQuestionPublic, ExamSubmission, FailedLoginAlert, FinancialLedgerEntry, getDefaultSemesterFee, GradeBreakdown, LibraryBook, LibraryCategoryId, LibraryLoan, OfficialSignaturesConfig, SchoolAnnouncement, SemesterReleaseConfig, Student, StudentFeePayment, TeacherDocument, TeacherProfile } from '../types.ts';

// Startup Firestore connectivity probe
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errorMsg = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errorMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  
  // Only log if not an expected offline fallback, timeout or quota notification
  if (
    !errorMsg.includes('TIMEOUT_FIRESTORE') &&
    !errorMsg.includes('Backend didn\'t respond') &&
    !errorMsg.includes('client is offline') &&
    !errorMsg.includes('resource-exhausted') &&
    !errorMsg.includes('Quota limit exceeded')
  ) {
    console.warn('Firestore Note:', JSON.stringify(errInfo));
  }
  return errInfo;
}

export interface FirebaseConnectionReport {
  status: 'connected' | 'error' | 'testing';
  code?: string;
  message?: string;
  solution?: string;
  lastChecked?: string;
}

export interface FirebaseSystemState {
  students?: Student[];
  teachers?: string[];
  courses?: Course[];
  grades?: Record<string, GradeBreakdown>;
  photos?: Record<string, string>;
  userPasswords?: Record<string, string>;
  availableYears?: string[];
  systemLocked?: boolean;
  gradePublished?: boolean;
  semesterRelease?: SemesterReleaseConfig;
  individualGradeRelease?: Record<string, boolean>;
  currentYear?: string;
  currentSemester?: string;
  churchLogo?: string;
  officialConfig?: OfficialSignaturesConfig;
  autoBlockThreshold?: number;
}

/**
 * Deeply sanitizes objects, arrays, numbers, and strings so Firestore NEVER encounters
 * 'undefined', 'NaN', or infinite numbers anywhere in the payload tree.
 */
export function sanitizeForFirestore<T>(data: T): T {
  const cleanNode = (val: any, seen: WeakSet<object>): any => {
    if (val === undefined || val === null) return null;
    const t = typeof val;
    if (t === 'number') {
      return Number.isFinite(val) ? val : 0;
    }
    if (t === 'string' || t === 'boolean') {
      return val;
    }
    if (t === 'function' || t === 'symbol') {
      return null;
    }
    if (typeof val === 'object') {
      if (seen.has(val)) return null;
      seen.add(val);
      if (val instanceof Date) {
        return val.toISOString();
      }
      if (Array.isArray(val)) {
        const arr: any[] = [];
        for (let i = 0; i < val.length; i++) {
          const item = val[i];
          if (item !== undefined && item !== null) {
            arr.push(cleanNode(item, seen));
          }
        }
        seen.delete(val);
        return arr;
      }
      const out: Record<string, any> = {};
      for (const k of Object.keys(val)) {
        const v = val[k];
        if (v !== undefined) {
          out[k] = cleanNode(v, seen);
        }
      }
      seen.delete(val);
      return out;
    }
    return null;
  };

  if (data === undefined) return null as unknown as T;
  return cleanNode(data, new WeakSet<object>()) as T;
}

/**
 * Actively checks connection and read/write permission to Cloud Firestore with extended timeout
 */
export async function checkFirebaseConnection(): Promise<FirebaseConnectionReport> {
  const timestamp = new Date().toLocaleTimeString();

  const pingPromise = async () => {
    const metaRef = doc(db, 'system_state', 'meta');
    try {
      const snap = await getDoc(metaRef);
      return snap.exists();
    } catch (err: any) {
      if (
        err?.code === 'resource-exhausted' ||
        String(err?.message || err).includes('Quota limit exceeded') ||
        String(err?.message || err).includes('Free daily write units')
      ) {
        throw err;
      }
      return false;
    }
  };

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('TIMEOUT_FIRESTORE')), 20000)
  );

  try {
    const success = await Promise.race([pingPromise(), timeoutPromise]);

    if (success) {
      return {
        status: 'connected',
        message: 'ከFirebase Cloud Firestore ዳታቤዝ ጋር በስኬት ተገናኝቷል (Connected to Firestore successfully)!',
        lastChecked: timestamp
      };
    } else {
      return {
        status: 'error',
        code: 'not-found',
        message: 'የFirestore ዳታቤዝ ሰነድ ማግኘት አልተቻለም።',
        solution: 'በFirebase Console ውስጥ Cloud Firestore Database መፈጠሩን ያረጋግጡ።',
        lastChecked: timestamp
      };
    }
  } catch (err: any) {
    const errorCode = err?.code || 'unknown';
    const errorMsg = String(err?.message || err);

    let message = 'ከFirebase Firestore ጋር መገናኘት አልተቻለም።';
    let solution = 'እባክዎ በFirebase Console ውስጥ Cloud Firestore Database መፈጠሩንና ደንቦች (Rules) ክፍት መሆናቸውን ያረጋግጡ።';

    if (
      errorCode.includes('resource-exhausted') ||
      errorMsg.includes('Quota limit exceeded') ||
      errorMsg.includes('Free daily write units')
    ) {
      const dbId = (firebaseConfig as any).firestoreDatabaseId || 'ai-studio-9518b017-d65d-4510-a375-8c1ffab3693a';
      const consoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${dbId}/data?openUpgradeDialog=true`;
      message = 'የFirebase ነፃ ዕለታዊ የመፃፍ መጠን ገደብ አልቋል (Free Daily Write Quota Exceeded)።';
      solution = `በFirebase Spark plan ነፃ አጠቃቀም ገደብ ምክንያት የዛሬው የክላውድ መፃፍ መጠን አልቋል።\n` +
        `• መረጃዎች በሙሉ በኮምፒውተርዎ (Local Storage) ላይ በጥንቃቄ ተመዝግበው ይቆያሉ።\n` +
        `• ገደቡ ነገ ሲታደስ በራሱ ይገናኛል፤ ወይም በFirebase Console ውስጥ ማሻሻል ይቻላል፦\n` +
        consoleUrl;
    } else if (
      errorMsg.includes('Cloud Firestore API has not been used') ||
      errorMsg.includes('firestore.googleapis.com') ||
      errorMsg.includes('it is disabled') ||
      errorMsg.includes('not been used in project')
    ) {
      message = `በGoogle Cloud/Firebase ፕሮጀክት (${firebaseConfig.projectId}) ውስጥ Cloud Firestore Database ገና አልተከፈተም (Firestore is not enabled yet)።`;
      solution = `1. ወደ Firebase Console ይሂዱ፦ https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore\n` +
        `2. "Create database" የሚለውን አዝራር ይጫኑ።\n` +
        `3. "Start in test mode" የሚለውን ይምረጡና "Enable" ይጫኑ።\n` +
        `4. ከዚያ በኋላ እዚህ መጥተው "ግንኙነት ፈትሽ" ሲጫኑ ወዲያውኑ ይገናኛል!`;
    } else if (
      errorCode.includes('permission-denied') ||
      errorMsg.includes('permission-denied') ||
      errorMsg.includes('insufficient permissions')
    ) {
      message = 'የፍቃድ እክል (Permission Denied): የFirestore Security Rules ዝግ ናቸው ወይም አልተፈቀደም።';
      solution = `1. ወደ Firebase Console > Firestore Database > Rules ክፍል ይሂዱ።\n` +
        `2. "allow read, write: if true;" ብለው በማስተካከል "Publish" የሚለውን ይጫኑ።`;
    } else if (errorCode.includes('not-found') || errorMsg.includes('NOT_FOUND')) {
      message = 'ዳታቤዙ አልተፈጠረም (Database Not Found)።';
      solution = `በFirebase Console ውስጥ ገብተው Cloud Firestore Database መፍጠርዎን ያረጋግጡ።`;
    } else if (errorMsg.includes('TIMEOUT_FIRESTORE')) {
      message = 'የዳታቤዝ ግንኙነት ምላሽ ዘግይቷል (Connection Timeout)።';
      solution = 'የኢንተርኔት ግንኙነትዎን ያረጋግጡ፤ ዳታቤዙ በጀርባ እየተገናኘ ነው፤ እባክዎ እንደገና ይሞክሩ።';
    } else if (errorCode.includes('unavailable') || errorMsg.includes('unavailable') || errorMsg.includes('client is offline')) {
      message = 'የኢንተርኔት ግንኙነት እክል (Service Unavailable / Offline)።';
      solution = 'የኮምፒውተርዎን ወይም የሞባይልዎን የኢንተርኔት ግንኙነት ያረጋግጡ።';
    }

    handleFirestoreError(err, OperationType.GET, 'system_state/meta');

    return {
      status: 'error',
      code: errorCode,
      message,
      solution,
      lastChecked: timestamp
    };
  }
}

/**
 * Loads system state from Firestore with individual document error-resilience
 */
export async function loadInitialFromFirestore(): Promise<FirebaseSystemState | null> {
  try {
    const [metaRes, studentsRes, coursesRes, gradesRes, passwordsRes, photosRes, brandRes, officialRes] = await Promise.allSettled([
      getDoc(doc(db, 'system_state', 'meta')),
      getDoc(doc(db, 'system_state', 'students')),
      getDoc(doc(db, 'system_state', 'courses')),
      getDoc(doc(db, 'system_state', 'grades')),
      getDoc(doc(db, 'system_state', 'passwords')),
      getDoc(doc(db, 'system_state', 'photos')),
      getDoc(doc(db, '_system_settings', 'branding')),
      getDoc(doc(db, 'system_state', 'official_signatures'))
    ]);

    let hasAnyData = false;
    const state: FirebaseSystemState = {};

    const metaDoc = metaRes.status === 'fulfilled' ? metaRes.value : null;
    if (metaDoc && metaDoc.exists()) {
      hasAnyData = true;
      const data = metaDoc.data();
      if (typeof data.systemLocked === 'boolean') state.systemLocked = data.systemLocked;
      if (typeof data.gradePublished === 'boolean') state.gradePublished = data.gradePublished;
      if (data.semesterRelease) state.semesterRelease = data.semesterRelease;
      if (data.individualGradeRelease && typeof data.individualGradeRelease === 'object') {
        state.individualGradeRelease = data.individualGradeRelease;
      }
      if (data.currentYear) state.currentYear = data.currentYear;
      if (data.currentSemester) state.currentSemester = data.currentSemester;
      if (Array.isArray(data.availableYears)) state.availableYears = data.availableYears;
      if (Array.isArray(data.teachers)) state.teachers = data.teachers;
      if (typeof data.autoBlockThreshold === 'number') state.autoBlockThreshold = data.autoBlockThreshold;
    }

    const studentsDoc = studentsRes.status === 'fulfilled' ? studentsRes.value : null;
    if (studentsDoc && studentsDoc.exists()) {
      hasAnyData = true;
      const data = studentsDoc.data();
      if (Array.isArray(data.list) && data.list.length > 0) state.students = data.list;
    }

    const coursesDoc = coursesRes.status === 'fulfilled' ? coursesRes.value : null;
    if (coursesDoc && coursesDoc.exists()) {
      hasAnyData = true;
      const data = coursesDoc.data();
      if (Array.isArray(data.list) && data.list.length > 0) state.courses = data.list;
    }

    const gradesDoc = gradesRes.status === 'fulfilled' ? gradesRes.value : null;
    if (gradesDoc && gradesDoc.exists()) {
      hasAnyData = true;
      const data = gradesDoc.data();
      if (data.data) state.grades = data.data;
    }

    const passwordsDoc = passwordsRes.status === 'fulfilled' ? passwordsRes.value : null;
    if (passwordsDoc && passwordsDoc.exists()) {
      hasAnyData = true;
      const data = passwordsDoc.data();
      if (data.data) state.userPasswords = data.data;
    }

    const photosDoc = photosRes.status === 'fulfilled' ? photosRes.value : null;
    if (photosDoc && photosDoc.exists()) {
      hasAnyData = true;
      const data = photosDoc.data();
      if (data.data) state.photos = data.data;
    }

    const brandDoc = brandRes.status === 'fulfilled' ? brandRes.value : null;
    if (brandDoc && brandDoc.exists()) {
      hasAnyData = true;
      const data = brandDoc.data();
      if (data.churchLogo) state.churchLogo = data.churchLogo;
    }

    const officialDoc = officialRes.status === 'fulfilled' ? officialRes.value : null;
    if (officialDoc && officialDoc.exists()) {
      hasAnyData = true;
      const data = officialDoc.data();
      if (data) state.officialConfig = data as OfficialSignaturesConfig;
    }

    if (!hasAnyData) {
      return null;
    }

    return state;
  } catch (error) {
    console.warn('Firebase initial load note:', error);
    return null;
  }
}

export async function syncMetaToFirestore(meta: {
  systemLocked: boolean;
  gradePublished: boolean;
  semesterRelease?: SemesterReleaseConfig;
  individualGradeRelease?: Record<string, boolean>;
  currentYear: string;
  currentSemester: string;
  availableYears: string[];
  teachers: string[];
  autoBlockThreshold?: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(meta);
    await setDoc(doc(db, 'system_state', 'meta'), clean, { merge: true });
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving meta to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/meta');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function syncStudentsToFirestore(students: Student[]): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(students);
    await setDoc(doc(db, 'system_state', 'students'), { list: clean }, { merge: true });
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving students to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/students');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function syncCoursesToFirestore(courses: Course[]): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(courses);
    await setDoc(doc(db, 'system_state', 'courses'), { list: clean }, { merge: true });
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving courses to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/courses');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function syncGradesToFirestore(grades: Record<string, GradeBreakdown>): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(grades);
    const writePromise = setDoc(doc(db, 'system_state', 'grades'), { data: clean }, { merge: true });
    const timeoutPromise = new Promise<{ timeout: true }>((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT_FIRESTORE_WRITE')), 5000)
    );
    await Promise.race([writePromise, timeoutPromise]);
    return { success: true };
  } catch (e: any) {
    const errorMsg = e?.message || String(e);
    console.warn('Firestore grades sync note:', errorMsg);
    if (
      !errorMsg.includes('Quota limit exceeded') &&
      !errorMsg.includes('resource-exhausted') &&
      !errorMsg.includes('Free daily write units') &&
      !errorMsg.includes('TIMEOUT_FIRESTORE_WRITE')
    ) {
      handleFirestoreError(e, OperationType.WRITE, 'system_state/grades');
    }
    return { success: false, error: errorMsg };
  }
}

export async function syncPasswordsToFirestore(userPasswords: Record<string, string>): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(userPasswords);
    await setDoc(doc(db, 'system_state', 'passwords'), { data: clean }, { merge: true });
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving passwords to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/passwords');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function syncPhotosToFirestore(photos: Record<string, string>): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(photos);
    await setDoc(doc(db, 'system_state', 'photos'), { data: clean }, { merge: true });
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving photos to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/photos');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function syncChurchLogoToFirestore(logo: string): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanLogo = logo || '';
    await Promise.allSettled([
      setDoc(doc(db, 'system_state', 'branding'), { churchLogo: cleanLogo, updatedAt: new Date().toISOString() }, { merge: true }),
      setDoc(doc(db, '_system_settings', 'branding'), { churchLogo: cleanLogo, updatedAt: new Date().toISOString() }, { merge: true })
    ]);
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving church logo to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/branding');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function loadChurchLogoFromFirestore(): Promise<string | null> {
  try {
    const brandSnap = await getDoc(doc(db, 'system_state', 'branding'));
    if (brandSnap.exists() && brandSnap.data()?.churchLogo) {
      return brandSnap.data()?.churchLogo;
    }
  } catch (_) {}
  try {
    const brandSnapOld = await getDoc(doc(db, '_system_settings', 'branding'));
    if (brandSnapOld.exists() && brandSnapOld.data()?.churchLogo) {
      return brandSnapOld.data()?.churchLogo;
    }
  } catch (e) {
    console.warn('Error loading church logo from Firestore:', e);
  }
  return null;
}

export async function syncOfficialConfigToFirestore(config: OfficialSignaturesConfig): Promise<{ success: boolean; error?: string }> {
  try {
    const clean = sanitizeForFirestore(config);
    await setDoc(doc(db, 'system_state', 'official_signatures'), clean, { merge: true });
    return { success: true };
  } catch (e: any) {
    console.warn('Error saving official config to Firestore:', e);
    handleFirestoreError(e, OperationType.WRITE, 'system_state/official_signatures');
    return { success: false, error: e?.message || String(e) };
  }
}

/**
 * Pushes entire system state to Firebase Firestore at once
 */
export async function pushAllStateToFirestore(payload: {
  meta: {
    systemLocked: boolean;
    gradePublished: boolean;
    semesterRelease?: SemesterReleaseConfig;
    individualGradeRelease?: Record<string, boolean>;
    currentYear: string;
    currentSemester: string;
    availableYears: string[];
    teachers: string[];
    autoBlockThreshold?: number;
  };
  students: Student[];
  courses: Course[];
  grades: Record<string, GradeBreakdown>;
  passwords: Record<string, string>;
  photos: Record<string, string>;
  churchLogo?: string;
  officialConfig?: OfficialSignaturesConfig;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const promises: Promise<any>[] = [
      setDoc(doc(db, 'system_state', 'meta'), sanitizeForFirestore(payload.meta), { merge: true }),
      setDoc(doc(db, 'system_state', 'students'), { list: sanitizeForFirestore(payload.students) }, { merge: true }),
      setDoc(doc(db, 'system_state', 'courses'), { list: sanitizeForFirestore(payload.courses) }, { merge: true }),
      setDoc(doc(db, 'system_state', 'grades'), { data: sanitizeForFirestore(payload.grades) }, { merge: true }),
      setDoc(doc(db, 'system_state', 'passwords'), { data: sanitizeForFirestore(payload.passwords) }, { merge: true }),
      setDoc(doc(db, 'system_state', 'photos'), { data: sanitizeForFirestore(payload.photos) }, { merge: true }),
      setDoc(doc(db, 'system_state', 'connection_ping'), { lastPing: new Date().toISOString(), app: 'birbir_bible_school' }, { merge: true })
    ];

    if (payload.churchLogo) {
      promises.push(
        setDoc(doc(db, '_system_settings', 'branding'), { churchLogo: payload.churchLogo, updatedAt: new Date().toISOString() }, { merge: true }),
        setDoc(doc(db, 'system_state', 'branding'), { churchLogo: payload.churchLogo, updatedAt: new Date().toISOString() }, { merge: true })
      );
    }

    if (payload.officialConfig) {
      promises.push(
        setDoc(doc(db, 'system_state', 'official_signatures'), sanitizeForFirestore(payload.officialConfig), { merge: true })
      );
    }

    await Promise.all(promises);
    return { success: true };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, 'system_state');
    return { success: false, error: err?.message || String(err) };
  }
}

/**
 * Subscribes to real-time updates from Firestore so that all changes made by teachers or admin
 * are immediately reflected live across all browsers and devices without needing manual reload.
 */
export function subscribeToSystemState(callbacks: {
  onMetaChange?: (meta: {
    systemLocked?: boolean;
    gradePublished?: boolean;
    semesterRelease?: SemesterReleaseConfig;
    individualGradeRelease?: Record<string, boolean>;
    currentYear?: string;
    currentSemester?: string;
    availableYears?: string[];
    teachers?: string[];
    autoBlockThreshold?: number;
  }) => void;
  onStudentsChange?: (students: Student[]) => void;
  onCoursesChange?: (courses: Course[]) => void;
  onGradesChange?: (grades: Record<string, GradeBreakdown>) => void;
  onPasswordsChange?: (passwords: Record<string, string>) => void;
  onPhotosChange?: (photos: Record<string, string>) => void;
  onLogoChange?: (logo: string) => void;
  onOfficialConfigChange?: (config: OfficialSignaturesConfig) => void;
}): () => void {
  const unsubscribes: Unsubscribe[] = [];

  try {
    // 1. Meta
    const unsubMeta = onSnapshot(doc(db, 'system_state', 'meta'), (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists() && callbacks.onMetaChange) {
        const data = snap.data();
        callbacks.onMetaChange({
          systemLocked: data.systemLocked,
          gradePublished: data.gradePublished,
          semesterRelease: data.semesterRelease,
          individualGradeRelease:
            data.individualGradeRelease && typeof data.individualGradeRelease === 'object'
              ? data.individualGradeRelease
              : undefined,
          currentYear: data.currentYear,
          currentSemester: data.currentSemester,
          availableYears: data.availableYears,
          teachers: data.teachers,
          autoBlockThreshold: typeof data.autoBlockThreshold === 'number' ? data.autoBlockThreshold : undefined
        });
      }
    }, (err) => {
      console.warn('Meta snapshot notice:', err);
    });
    unsubscribes.push(unsubMeta);

    // 2. Students
    const unsubStudents = onSnapshot(doc(db, 'system_state', 'students'), (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists() && callbacks.onStudentsChange) {
        const data = snap.data();
        if (Array.isArray(data.list) && data.list.length > 0) {
          callbacks.onStudentsChange(data.list);
        }
      }
    }, (err) => {
      console.warn('Students snapshot notice:', err);
    });
    unsubscribes.push(unsubStudents);

    // 3. Courses
    const unsubCourses = onSnapshot(doc(db, 'system_state', 'courses'), (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists() && callbacks.onCoursesChange) {
        const data = snap.data();
        if (Array.isArray(data.list) && data.list.length > 0) {
          callbacks.onCoursesChange(data.list);
        }
      }
    }, (err) => {
      console.warn('Courses snapshot notice:', err);
    });
    unsubscribes.push(unsubCourses);

    // 4. Grades
    const unsubGrades = onSnapshot(doc(db, 'system_state', 'grades'), (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists() && callbacks.onGradesChange) {
        const data = snap.data();
        if (data.data) {
          callbacks.onGradesChange(data.data);
        }
      }
    }, (err) => {
      console.warn('Grades snapshot notice:', err);
    });
    unsubscribes.push(unsubGrades);

    // 5. Passwords
    const unsubPasswords = onSnapshot(doc(db, 'system_state', 'passwords'), (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists() && callbacks.onPasswordsChange) {
        const data = snap.data();
        if (data.data) {
          callbacks.onPasswordsChange(data.data);
        }
      }
    }, (err) => {
      console.warn('Passwords snapshot notice:', err);
    });
    unsubscribes.push(unsubPasswords);

    // 6. Photos
    const unsubPhotos = onSnapshot(doc(db, 'system_state', 'photos'), (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (snap.exists() && callbacks.onPhotosChange) {
        const data = snap.data();
        if (data.data) {
          callbacks.onPhotosChange(data.data);
        }
      }
    }, (err) => {
      console.warn('Photos snapshot notice:', err);
    });
    unsubscribes.push(unsubPhotos);

    // 7. Church Logo Branding
    const unsubBranding = onSnapshot(doc(db, '_system_settings', 'branding'), (snap) => {
      if (snap.exists() && callbacks.onLogoChange) {
        const data = snap.data();
        if (data.churchLogo) {
          callbacks.onLogoChange(data.churchLogo);
        }
      }
    }, (err) => {
      console.warn('Branding snapshot notice:', err);
    });
    unsubscribes.push(unsubBranding);

    // 8. Official Signatures and Stamp
    const unsubOfficial = onSnapshot(doc(db, 'system_state', 'official_signatures'), (snap) => {
      if (snap.exists() && callbacks.onOfficialConfigChange) {
        const data = snap.data();
        if (data) {
          callbacks.onOfficialConfigChange(data as OfficialSignaturesConfig);
        }
      }
    }, (err) => {
      console.warn('Official config snapshot notice:', err);
    });
    unsubscribes.push(unsubOfficial);

  } catch (err) {
    console.warn('Error setting up snapshot listeners:', err);
  }

  return () => {
    unsubscribes.forEach((unsub) => {
      try {
        unsub();
      } catch (_) {}
    });
  };
}

/**
 * Normalizes a security alert payload strictly within firebase-blueprint.json boundaries
 */
function sanitizeSecurityAlertPayload(alert: FailedLoginAlert): FailedLoginAlert {
  const safeId = String(alert.id || `sec_${Date.now()}`).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const out: FailedLoginAlert = {
    id: safeId,
    role: alert.role,
    attemptedTarget: String(alert.attemptedTarget || 'UNKNOWN').slice(0, 160),
    reason: alert.reason,
    maskedKey: String(alert.maskedKey || '').slice(0, 64),
    timestampIso: String(alert.timestampIso || new Date().toISOString()).slice(0, 64),
    timestampMs: Number.isFinite(alert.timestampMs) && alert.timestampMs > 0 ? alert.timestampMs : Date.now(),
    read: Boolean(alert.read)
  };
  if (alert.deviceInfo) {
    out.deviceInfo = String(alert.deviceInfo).slice(0, 120);
  }
  if (alert.browserId) {
    out.browserId = String(alert.browserId).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  }
  if (alert.browserName) {
    out.browserName = String(alert.browserName).slice(0, 120);
  }
  if (alert.locationLabel) {
    out.locationLabel = String(alert.locationLabel).slice(0, 200);
  }
  if (alert.email) {
    out.email = String(alert.email).slice(0, 160);
  }
  if (alert.severity) {
    out.severity = alert.severity;
  }
  if (typeof alert.emailNotified === 'boolean') {
    out.emailNotified = alert.emailNotified;
  }
  if (alert.emailDispatchStatus) {
    out.emailDispatchStatus = alert.emailDispatchStatus;
  }
  if (alert.emailTarget) {
    out.emailTarget = String(alert.emailTarget).slice(0, 160);
  }
  if (typeof alert.smsNotified === 'boolean') {
    out.smsNotified = alert.smsNotified;
  }
  if (alert.smsDispatchStatus) {
    out.smsDispatchStatus = alert.smsDispatchStatus;
  }
  if (alert.smsTarget) {
    out.smsTarget = String(alert.smsTarget).slice(0, 32);
  }
  if (typeof alert.telegramNotified === 'boolean') {
    out.telegramNotified = alert.telegramNotified;
  }
  if (alert.telegramDispatchStatus) {
    out.telegramDispatchStatus = alert.telegramDispatchStatus;
  }
  if (alert.telegramTarget) {
    out.telegramTarget = String(alert.telegramTarget).slice(0, 64);
  }
  return out;
}

export async function recordSecurityAlertToFirestore(alert: FailedLoginAlert): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeSecurityAlertPayload({ ...alert, read: false });
  const path = `security_alerts/${payload.id}`;
  try {
    await setDoc(doc(db, 'security_alerts', payload.id), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.CREATE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function updateSecurityAlertEmailStatusInFirestore(
  alertId: string,
  status: 'SENT' | 'PENDING_CONFIG' | 'FAILED',
  emailTarget: string,
  sms?: {
    status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
    targetPhone: string;
  },
  telegram?: {
    status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
    target: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const path = `security_alerts/${alertId}`;
  try {
    const patch: Record<string, unknown> = {
      emailNotified: status === 'SENT',
      emailDispatchStatus: status,
      emailTarget: String(emailTarget || 'gela.desta@gmail.com').slice(0, 160)
    };
    if (sms) {
      patch.smsNotified = sms.status === 'SENT';
      patch.smsDispatchStatus = sms.status;
      patch.smsTarget = String(sms.targetPhone || '+251925701628').slice(0, 32);
    }
    if (telegram) {
      patch.telegramNotified = telegram.status === 'SENT';
      patch.telegramDispatchStatus = telegram.status;
      patch.telegramTarget = String(telegram.target || 'Telegram Admin').slice(0, 64);
    }
    await updateDoc(doc(db, 'security_alerts', alertId), patch);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.UPDATE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function markSecurityAlertReadInFirestore(alertId: string): Promise<{ success: boolean; error?: string }> {
  const path = `security_alerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'security_alerts', alertId), { read: true });
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.UPDATE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function markAllSecurityAlertsReadInFirestore(alertIds: string[]): Promise<{ success: boolean; error?: string }> {
  if (alertIds.length === 0) return { success: true };
  try {
    for (let i = 0; i < alertIds.length; i += 450) {
      const batch = writeBatch(db);
      alertIds.slice(i, i + 450).forEach((id) => {
        batch.update(doc(db, 'security_alerts', id), { read: true });
      });
      await batch.commit();
    }
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.UPDATE, 'security_alerts');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteSecurityAlertInFirestore(alertId: string): Promise<{ success: boolean; error?: string }> {
  const path = `security_alerts/${alertId}`;
  try {
    await deleteDoc(doc(db, 'security_alerts', alertId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function clearAllSecurityAlertsInFirestore(alertIds: string[]): Promise<{ success: boolean; error?: string }> {
  if (alertIds.length === 0) return { success: true };
  try {
    for (let i = 0; i < alertIds.length; i += 450) {
      const batch = writeBatch(db);
      alertIds.slice(i, i + 450).forEach((id) => {
        batch.delete(doc(db, 'security_alerts', id));
      });
      await batch.commit();
    }
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, 'security_alerts');
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToSecurityAlerts(
  onAlertsChange: (alerts: FailedLoginAlert[]) => void
): () => void {
  const path = 'security_alerts';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: FailedLoginAlert[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as FailedLoginAlert;
          if (data && data.id) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
        onAlertsChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

function sanitizeBlockedBrowserPayload(record: BlockedBrowserRecord): BlockedBrowserRecord {
  const safeId = String(record.browserId || `brw_${Date.now()}`).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const out: BlockedBrowserRecord = {
    browserId: safeId,
    blocked: Boolean(record.blocked),
    reason: String(record.reason || 'Unauthorized login attempts').slice(0, 200),
    blockedAtIso: String(record.blockedAtIso || new Date().toISOString()).slice(0, 64),
    blockedAtMs: Number.isFinite(record.blockedAtMs) && record.blockedAtMs > 0 ? record.blockedAtMs : Date.now(),
    blockedBy: String(record.blockedBy || 'ADMIN').slice(0, 64)
  };
  if (record.attemptedRole) out.attemptedRole = record.attemptedRole;
  if (record.attemptedTarget) out.attemptedTarget = String(record.attemptedTarget).slice(0, 160);
  if (record.deviceInfo) out.deviceInfo = String(record.deviceInfo).slice(0, 120);
  return out;
}

export async function setBrowserBlockStatusInFirestore(record: BlockedBrowserRecord): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeBlockedBrowserPayload(record);
  const path = `blocked_browsers/${payload.browserId}`;
  try {
    await setDoc(doc(db, 'blocked_browsers', payload.browserId), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteBlockedBrowserInFirestore(browserId: string): Promise<{ success: boolean; error?: string }> {
  const path = `blocked_browsers/${browserId}`;
  try {
    await deleteDoc(doc(db, 'blocked_browsers', browserId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToMyBrowserBlockStatus(
  browserId: string,
  onStatusChange: (record: BlockedBrowserRecord | null) => void
): () => void {
  const safeId = browserId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `blocked_browsers/${safeId}`;
  try {
    return onSnapshot(
      doc(db, 'blocked_browsers', safeId),
      (snap) => {
        if (!snap.exists()) {
          onStatusChange(null);
          return;
        }
        onStatusChange(snap.data() as BlockedBrowserRecord);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
    return () => {};
  }
}

export function subscribeToAllBlockedBrowsers(
  onListChange: (list: BlockedBrowserRecord[]) => void
): () => void {
  const path = 'blocked_browsers';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: BlockedBrowserRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as BlockedBrowserRecord;
          if (data && data.browserId) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.blockedAtMs || 0) - (a.blockedAtMs || 0));
        onListChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

function sanitizeActiveSessionPayload(session: ActiveSessionRecord): ActiveSessionRecord {
  const safeSessionId = String(session.sessionId || `sess_${Date.now()}`).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const safeBrowserId = String(session.browserId || `brw_${Date.now()}`).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const now = Date.now();
  const out: ActiveSessionRecord = {
    sessionId: safeSessionId,
    role: session.role,
    userId: String(session.userId || 'UNKNOWN').slice(0, 160),
    userName: String(session.userName || 'Unknown User').slice(0, 160),
    browserId: safeBrowserId,
    browserName: String(session.browserName || 'Web Browser').slice(0, 120),
    deviceInfo: String(session.deviceInfo || 'Web Browser').slice(0, 160),
    locationLabel: String(session.locationLabel || 'Unknown Location').slice(0, 200),
    active: Boolean(session.active),
    loginAtIso: String(session.loginAtIso || new Date(now).toISOString()).slice(0, 64),
    loginAtMs: Number.isFinite(session.loginAtMs) && session.loginAtMs > 0 ? session.loginAtMs : now,
    lastSeenIso: String(session.lastSeenIso || new Date(now).toISOString()).slice(0, 64),
    lastSeenMs: Number.isFinite(session.lastSeenMs) && session.lastSeenMs > 0 ? session.lastSeenMs : now
  };
  if (session.program === 'Degree' || session.program === 'Diploma') {
    out.program = session.program;
  }
  if (session.email) {
    out.email = String(session.email).slice(0, 160);
  }
  if (session.osName) {
    out.osName = String(session.osName).slice(0, 64);
  }
  if (session.deviceType === 'Mobile' || session.deviceType === 'Tablet' || session.deviceType === 'Desktop') {
    out.deviceType = session.deviceType;
  }
  if (session.countryCode) {
    out.countryCode = String(session.countryCode).slice(0, 16);
  }
  if (session.timezone) {
    out.timezone = String(session.timezone).slice(0, 80);
  }
  if (session.ipMasked) {
    out.ipMasked = String(session.ipMasked).slice(0, 64);
  }
  return out;
}

export async function upsertActiveSessionToFirestore(session: ActiveSessionRecord): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeActiveSessionPayload(session);
  const path = `active_sessions/${payload.sessionId}`;
  try {
    await setDoc(doc(db, 'active_sessions', payload.sessionId), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function markActiveSessionEndedInFirestore(session: ActiveSessionRecord): Promise<{ success: boolean; error?: string }> {
  const now = Date.now();
  return upsertActiveSessionToFirestore({
    ...session,
    active: false,
    lastSeenIso: new Date(now).toISOString(),
    lastSeenMs: now
  });
}

export async function deleteActiveSessionFromFirestore(sessionId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = sessionId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `active_sessions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'active_sessions', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToActiveSessions(
  onSessionsChange: (sessions: ActiveSessionRecord[]) => void
): () => void {
  const path = 'active_sessions';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: ActiveSessionRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as ActiveSessionRecord;
          if (data && data.sessionId) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.lastSeenMs || 0) - (a.lastSeenMs || 0));
        onSessionsChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function syncAutoBlockThresholdToFirestore(threshold: number): Promise<{ success: boolean; error?: string }> {
  try {
    await setDoc(doc(db, 'system_state', 'meta'), { autoBlockThreshold: threshold }, { merge: true });
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, 'system_state/meta');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function fetchAutoBlockThresholdFromFirestore(): Promise<number | null> {
  try {
    const snap = await getDoc(doc(db, 'system_state', 'meta'));
    if (snap.exists()) {
      const val = snap.data()?.autoBlockThreshold;
      if (typeof val === 'number') return val;
    }
    return null;
  } catch (_) {
    return null;
  }
}

export function makeTeacherProfileId(teacherName: string): string {
  const clean = String(teacherName || '').trim();
  // Deterministic 32-bit FNV-1a hash so Amharic/Unicode teacher names map cleanly to valid Firestore doc IDs
  let h1 = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    h1 ^= clean.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  const hex = (h1 >>> 0).toString(16).padStart(8, '0');
  const asciiSlug = clean
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24);
  return asciiSlug ? `tp_${asciiSlug}_${hex}` : `tp_${hex}_${clean.length}`;
}

export function isSafeTeacherDocumentDataUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  if (url.length > 600000) return false;
  return (
    /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/.test(url) ||
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)
  );
}

function sanitizeTeacherProfilePayload(profile: TeacherProfile): TeacherProfile {
  const safeId = (profile.id || makeTeacherProfileId(profile.teacherName))
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const validDocs: TeacherDocument[] = Array.isArray(profile.documents)
    ? profile.documents
        .filter((d) => d && d.id && isSafeTeacherDocumentDataUrl(d.dataUrl))
        .slice(0, 5)
        .map((d) => ({
          id: String(d.id).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128),
          title: String(d.title || d.fileName || 'Document').slice(0, 160),
          docType: ['DEGREE', 'DIPLOMA', 'TRANSCRIPT', 'CERTIFICATE', 'CV', 'OTHER'].includes(d.docType) ? d.docType : 'OTHER',
          fileName: String(d.fileName || 'credential').slice(0, 160),
          mimeType: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(d.mimeType)
            ? d.mimeType
            : 'application/pdf',
          sizeBytes: Number.isFinite(d.sizeBytes) && d.sizeBytes >= 0 ? Math.round(d.sizeBytes) : 0,
          dataUrl: d.dataUrl.slice(0, 600000),
          uploadedAtIso: String(d.uploadedAtIso || new Date(now).toISOString()).slice(0, 64)
        }))
    : [];

  const out: TeacherProfile = {
    id: safeId,
    teacherName: String(profile.teacherName || 'Instructor').slice(0, 160),
    graduatedSchool: String(profile.graduatedSchool || '').slice(0, 200),
    documents: validDocs,
    updatedAtIso: String(profile.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(profile.updatedAtMs) && profile.updatedAtMs > 0 ? profile.updatedAtMs : now
  };
  if (profile.email) out.email = String(profile.email).trim().slice(0, 160);
  if (profile.phone) out.phone = String(profile.phone).trim().slice(0, 32);
  if (profile.photoUrl && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(profile.photoUrl)) {
    out.photoUrl = profile.photoUrl.slice(0, 260000);
  }
  if (profile.qualification) out.qualification = String(profile.qualification).trim().slice(0, 160);
  if (profile.fieldOfStudy) out.fieldOfStudy = String(profile.fieldOfStudy).trim().slice(0, 160);
  if (profile.graduationYear) out.graduationYear = String(profile.graduationYear).trim().slice(0, 32);
  if (profile.bio) out.bio = String(profile.bio).trim().slice(0, 1000);
  return out;
}

export async function upsertTeacherProfileToFirestore(profile: TeacherProfile): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeTeacherProfilePayload(profile);
  const path = `teacher_profiles/${payload.id}`;
  try {
    await setDoc(doc(db, 'teacher_profiles', payload.id), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteTeacherProfileFromFirestore(profileId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = profileId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `teacher_profiles/${safeId}`;
  try {
    await deleteDoc(doc(db, 'teacher_profiles', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToTeacherProfiles(
  onProfilesChange: (profiles: TeacherProfile[]) => void
): () => void {
  const path = 'teacher_profiles';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: TeacherProfile[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as TeacherProfile;
          if (data && data.id && data.teacherName) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onProfilesChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export function makeStudentFeePaymentId(studentUid: string, academicYear: string, semester: string): string {
  const safeUid = String(studentUid || 'unknown').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 80);
  const safeYear = String(academicYear || '2019').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 16);
  const safeSem = String(semester || '1').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 8);
  return `fee_${safeUid}_${safeYear}_s${safeSem}`.slice(0, 128);
}

function sanitizeStudentFeePaymentPayload(payment: StudentFeePayment): StudentFeePayment {
  const safeId = (payment.id || makeStudentFeePaymentId(payment.studentUid, payment.academicYear, payment.semester))
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const program = payment.program === 'Degree' ? 'Degree' : 'Diploma';
  const defaultFee = getDefaultSemesterFee(program);
  const expectedFee = Number.isFinite(payment.expectedFee) && payment.expectedFee >= 0
    ? Math.min(1000000, Math.round(payment.expectedFee))
    : defaultFee;
  const amountPaid = Number.isFinite(payment.amountPaid) && payment.amountPaid >= 0
    ? Math.min(1000000, Math.round(payment.amountPaid))
    : 0;
  const status: StudentFeePayment['status'] =
    amountPaid >= expectedFee && expectedFee > 0 ? 'PAID' : amountPaid > 0 ? 'PARTIAL' : 'UNPAID';

  const out: StudentFeePayment = {
    id: safeId,
    studentUid: String(payment.studentUid || 'unknown').slice(0, 128),
    studentId: String(payment.studentId || 'UNKNOWN').slice(0, 64),
    studentName: String(payment.studentName || 'Student').slice(0, 160),
    program,
    academicYear: String(payment.academicYear || '2019').slice(0, 16),
    semester: String(payment.semester || '1').slice(0, 8),
    expectedFee,
    amountPaid,
    status,
    recordedBy: String(payment.recordedBy || 'Admin').slice(0, 120),
    updatedAtIso: String(payment.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(payment.updatedAtMs) && payment.updatedAtMs > 0 ? payment.updatedAtMs : now
  };

  if (payment.paymentDate) out.paymentDate = String(payment.paymentDate).slice(0, 32);
  if (
    payment.paymentMethod &&
    ['CASH', 'BANK_TRANSFER', 'TELEBIRR', 'CBE_BIRR', 'OTHER'].includes(payment.paymentMethod)
  ) {
    out.paymentMethod = payment.paymentMethod;
  }
  if (payment.receiptNumber) out.receiptNumber = String(payment.receiptNumber).trim().slice(0, 80);
  if (payment.notes) out.notes = String(payment.notes).trim().slice(0, 400);
  return out;
}

export async function upsertStudentFeePaymentToFirestore(payment: StudentFeePayment): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeStudentFeePaymentPayload(payment);
  const path = `student_fee_payments/${payload.id}`;
  try {
    await setDoc(doc(db, 'student_fee_payments', payload.id), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteStudentFeePaymentFromFirestore(paymentId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = paymentId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `student_fee_payments/${safeId}`;
  try {
    await deleteDoc(doc(db, 'student_fee_payments', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToStudentFeePayments(
  onPaymentsChange: (payments: StudentFeePayment[]) => void
): () => void {
  const path = 'student_fee_payments';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: StudentFeePayment[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as StudentFeePayment;
          if (data && data.id && data.studentUid) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onPaymentsChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

function sanitizeFinancialLedgerPayload(entry: FinancialLedgerEntry): FinancialLedgerEntry {
  const safeId = String(entry.id || `fin_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const type: FinancialLedgerEntry['type'] = entry.type === 'EXPENSE' ? 'EXPENSE' : 'INCOME';
  const validCategories: FinancialLedgerEntry['category'][] = [
    'TUITION',
    'DONATION',
    'OFFERING',
    'BOOK_SALES',
    'OTHER_INCOME',
    'INSTRUCTOR_ALLOWANCE',
    'UTILITIES_RENT',
    'TEACHING_MATERIALS',
    'MAINTENANCE',
    'STUDENT_SUPPORT',
    'OTHER_EXPENSE'
  ];
  const fallbackCat = type === 'INCOME' ? 'OTHER_INCOME' : 'OTHER_EXPENSE';
  const category = validCategories.includes(entry.category) ? entry.category : fallbackCat;
  const amount = Number.isFinite(entry.amount) && entry.amount > 0 ? Math.min(100000000, Math.round(entry.amount * 100) / 100) : 1;
  const createdMs = Number.isFinite(entry.createdAtMs) && entry.createdAtMs > 0 ? entry.createdAtMs : now;

  const out: FinancialLedgerEntry = {
    id: safeId,
    type,
    category,
    title: String(entry.title || 'Financial Entry').trim().slice(0, 200) || 'Financial Entry',
    amount,
    date: String(entry.date || new Date(now).toISOString().slice(0, 10)).slice(0, 32),
    academicYear: String(entry.academicYear || '2019').slice(0, 16),
    semester: String(entry.semester || '1').slice(0, 8),
    recordedBy: String(entry.recordedBy || 'Admin').slice(0, 120),
    recordedByRole: entry.recordedByRole === 'DEAN' ? 'DEAN' : 'ADMIN',
    createdAtIso: String(entry.createdAtIso || new Date(createdMs).toISOString()).slice(0, 64),
    createdAtMs: createdMs,
    updatedAtIso: String(entry.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(entry.updatedAtMs) && entry.updatedAtMs > 0 ? entry.updatedAtMs : now
  };

  if (
    entry.paymentMethod &&
    ['CASH', 'BANK_TRANSFER', 'TELEBIRR', 'CBE_BIRR', 'OTHER'].includes(entry.paymentMethod)
  ) {
    out.paymentMethod = entry.paymentMethod;
  }
  if (entry.referenceNo) out.referenceNo = String(entry.referenceNo).trim().slice(0, 80);
  if (entry.partyName) out.partyName = String(entry.partyName).trim().slice(0, 160);
  if (entry.notes) out.notes = String(entry.notes).trim().slice(0, 600);
  return out;
}

export async function upsertFinancialLedgerEntryToFirestore(entry: FinancialLedgerEntry): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeFinancialLedgerPayload(entry);
  const path = `financial_ledger/${payload.id}`;
  try {
    await setDoc(doc(db, 'financial_ledger', payload.id), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteFinancialLedgerEntryFromFirestore(entryId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = entryId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `financial_ledger/${safeId}`;
  try {
    await deleteDoc(doc(db, 'financial_ledger', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToFinancialLedger(
  onEntriesChange: (entries: FinancialLedgerEntry[]) => void
): () => void {
  const path = 'financial_ledger';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: FinancialLedgerEntry[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as FinancialLedgerEntry;
          if (data && data.id && data.title) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onEntriesChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

function sanitizeSchoolAnnouncementPayload(ann: SchoolAnnouncement): SchoolAnnouncement {
  const safeId = String(ann.id || `ann_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const validCategories: SchoolAnnouncement['category'][] = [
    'REGISTRATION',
    'TUITION_PAYMENT',
    'CLASS_START',
    'GENERAL'
  ];
  const category = validCategories.includes(ann.category) ? ann.category : 'GENERAL';
  const targetProgram: SchoolAnnouncement['targetProgram'] =
    ann.targetProgram === 'Degree' || ann.targetProgram === 'Diploma' ? ann.targetProgram : 'ALL';
  const createdMs = Number.isFinite(ann.createdAtMs) && ann.createdAtMs > 0 ? ann.createdAtMs : now;

  const out: SchoolAnnouncement = {
    id: safeId,
    category,
    targetProgram,
    academicYear: String(ann.academicYear || '2019').slice(0, 16),
    semester: String(ann.semester || '1').slice(0, 8),
    title: String(ann.title || 'School Announcement').trim().slice(0, 200) || 'School Announcement',
    message: String(ann.message || 'Official School Notice').trim().slice(0, 2000) || 'Official School Notice',
    pinned: Boolean(ann.pinned),
    active: ann.active !== false,
    publishedBy: String(ann.publishedBy || 'Administration').slice(0, 120),
    publishedByRole: ann.publishedByRole === 'DEAN' ? 'DEAN' : 'ADMIN',
    createdAtIso: String(ann.createdAtIso || new Date(createdMs).toISOString()).slice(0, 64),
    createdAtMs: createdMs,
    updatedAtIso: String(ann.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(ann.updatedAtMs) && ann.updatedAtMs > 0 ? ann.updatedAtMs : now
  };

  if (ann.targetAudience === 'STUDENTS' || ann.targetAudience === 'TEACHERS' || ann.targetAudience === 'BOTH') {
    out.targetAudience = ann.targetAudience;
  }
  if (ann.dateRangeLabel) {
    out.dateRangeLabel = String(ann.dateRangeLabel).trim().slice(0, 160);
  }
  if (typeof ann.emailBroadcastCount === 'number' && Number.isFinite(ann.emailBroadcastCount) && ann.emailBroadcastCount >= 0) {
    out.emailBroadcastCount = Math.min(100000, Math.round(ann.emailBroadcastCount));
  }
  return out;
}

export async function upsertSchoolAnnouncementToFirestore(ann: SchoolAnnouncement): Promise<{ success: boolean; error?: string }> {
  const payload = sanitizeSchoolAnnouncementPayload(ann);
  const path = `school_announcements/${payload.id}`;
  try {
    await setDoc(doc(db, 'school_announcements', payload.id), payload);
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteSchoolAnnouncementFromFirestore(announcementId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = announcementId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `school_announcements/${safeId}`;
  try {
    await deleteDoc(doc(db, 'school_announcements', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToSchoolAnnouncements(
  onAnnouncementsChange: (items: SchoolAnnouncement[]) => void
): () => void {
  const path = 'school_announcements';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: SchoolAnnouncement[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as SchoolAnnouncement;
          if (data && data.id && data.title) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onAnnouncementsChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

function sanitizeCourseExamPayload(exam: CourseExam): CourseExam {
  const safeId = String(exam.id || `exam_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const createdMs = Number.isFinite(exam.createdAtMs) && exam.createdAtMs > 0 ? exam.createdAtMs : now;

  const cleanQuestions: ExamQuestionPublic[] = (Array.isArray(exam.questions) ? exam.questions : [])
    .slice(0, 100)
    .map((q, idx) => {
      const qType =
        q.type === 'MCQ' || q.type === 'TRUE_FALSE' || q.type === 'MATCHING' || q.type === 'SHORT_ANSWER'
          ? q.type
          : 'MCQ';
      const pts = Number.isFinite(Number(q.points)) && Number(q.points) > 0 ? Math.min(1000, Number(q.points)) : 1;
      const outQ: ExamQuestionPublic = {
        id: String(q.id || `q_${idx + 1}`).replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64),
        type: qType,
        prompt: String(q.prompt || `ጥያቄ ${idx + 1}`).trim().slice(0, 2000) || `ጥያቄ ${idx + 1}`,
        points: pts
      };
      if (qType === 'MCQ' && Array.isArray(q.options)) {
        outQ.options = q.options.slice(0, 6).map((opt) => String(opt || '').trim().slice(0, 400));
      } else if (qType === 'MATCHING') {
        outQ.matchPrompts = Array.isArray(q.matchPrompts)
          ? q.matchPrompts.slice(0, 12).map((p) => String(p || '').trim().slice(0, 400))
          : [];
        outQ.matchChoices = Array.isArray(q.matchChoices)
          ? q.matchChoices.slice(0, 12).map((c) => String(c || '').trim().slice(0, 400))
          : [];
      }
      return outQ;
    });

  const computedTotal = cleanQuestions.reduce((acc, q) => acc + q.points, 0);
  const audienceMode =
    exam.targetAudienceMode === 'SINGLE' || exam.targetAudienceMode === 'SELECTED'
      ? exam.targetAudienceMode
      : 'ALL';
  const cleanTargetUids =
    audienceMode === 'ALL' || !Array.isArray(exam.targetStudentUids)
      ? []
      : Array.from(
          new Set(
            exam.targetStudentUids
              .map((u) => String(u || '').trim().slice(0, 128))
              .filter(Boolean)
          )
        ).slice(0, 500);

  const out: CourseExam = {
    id: safeId,
    courseId: String(exam.courseId || '').trim().slice(0, 128),
    courseName: String(exam.courseName || 'Course').trim().slice(0, 200) || 'Course',
    program: exam.program === 'Degree' ? 'Degree' : 'Diploma',
    academicYear: String(exam.academicYear || '2019').slice(0, 16),
    semester: String(exam.semester || '1').slice(0, 8),
    teacherName: String(exam.teacherName || 'Instructor').trim().slice(0, 160) || 'Instructor',
    title: String(exam.title || 'ፈተና').trim().slice(0, 200) || 'ፈተና',
    targetAudienceMode: audienceMode,
    targetStudentUids: cleanTargetUids,
    targetCriterionId: String(exam.targetCriterionId || 'mid').trim().slice(0, 64) || 'mid',
    targetCriterionLabel: String(exam.targetCriterionLabel || 'ሚድ').trim().slice(0, 120) || 'ሚድ',
    targetCriterionMax: Math.min(100, Math.max(1, Number(exam.targetCriterionMax) || 30)),
    timeLimitMinutes: Math.min(360, Math.max(0, Math.round(Number(exam.timeLimitMinutes) || 0))),
    published: Boolean(exam.published),
    showScoreAfterSubmit: exam.showScoreAfterSubmit !== false,
    allowRetake: Boolean(exam.allowRetake),
    totalPoints: Math.round(computedTotal * 100) / 100,
    questions: cleanQuestions,
    createdAtIso: String(exam.createdAtIso || new Date(createdMs).toISOString()).slice(0, 64),
    createdAtMs: createdMs,
    updatedAtIso: String(exam.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(exam.updatedAtMs) && exam.updatedAtMs > 0 ? exam.updatedAtMs : now
  };

  if (exam.instructions && String(exam.instructions).trim()) {
    out.instructions = String(exam.instructions).trim().slice(0, 2000);
  }

  return out;
}

function sanitizeCourseExamKeyPayload(
  exam: CourseExam,
  answerKey: CourseExamAnswerKey
): CourseExamAnswerKey {
  const now = Date.now();
  const cleanAnswers: Record<string, any> = {};
  for (const q of exam.questions) {
    const rawEntry = answerKey.answers?.[q.id] || {};
    const entry: Record<string, any> = {};
    if (q.type === 'MCQ') {
      const optCount = q.options?.length || 4;
      const idx = Number(rawEntry.correctOptionIndex);
      entry.correctOptionIndex = Number.isInteger(idx) && idx >= 0 && idx < optCount ? idx : 0;
    } else if (q.type === 'TRUE_FALSE') {
      entry.correctBoolean = rawEntry.correctBoolean === false ? false : true;
    } else if (q.type === 'MATCHING') {
      const promptCount = q.matchPrompts?.length || 0;
      const choiceCount = Math.max(1, q.matchChoices?.length || 1);
      const rawIndices = Array.isArray(rawEntry.correctMatchIndices) ? rawEntry.correctMatchIndices : [];
      entry.correctMatchIndices = Array.from({ length: promptCount }, (_, pi) => {
        const idx = Number(rawIndices[pi]);
        return Number.isInteger(idx) && idx >= 0 && idx < choiceCount ? idx : 0;
      });
    } else if (q.type === 'SHORT_ANSWER') {
      entry.acceptedAnswers = Array.isArray(rawEntry.acceptedAnswers)
        ? rawEntry.acceptedAnswers.map((a: string) => String(a || '').trim().slice(0, 300)).filter(Boolean).slice(0, 20)
        : [];
    }
    if (rawEntry.explanation && String(rawEntry.explanation).trim()) {
      entry.explanation = String(rawEntry.explanation).trim().slice(0, 600);
    }
    cleanAnswers[q.id] = entry;
  }

  return {
    id: exam.id,
    examId: exam.id,
    courseId: exam.courseId,
    teacherName: exam.teacherName,
    answers: cleanAnswers,
    updatedAtIso: new Date(now).toISOString(),
    updatedAtMs: now
  };
}

export function prepareCourseExamDocs(
  exam: CourseExam,
  answerKey: CourseExamAnswerKey
): { exam: CourseExam; answerKey: CourseExamAnswerKey } {
  const cleanExam = sanitizeCourseExamPayload(exam);
  const cleanKey = sanitizeCourseExamKeyPayload(cleanExam, answerKey);
  return { exam: cleanExam, answerKey: cleanKey };
}

export async function upsertCourseExamToFirestore(
  exam: CourseExam,
  answerKey: CourseExamAnswerKey
): Promise<{ success: boolean; exam: CourseExam; answerKey: CourseExamAnswerKey; error?: string }> {
  const { exam: cleanExam, answerKey: cleanKey } = prepareCourseExamDocs(exam, answerKey);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'course_exams', cleanExam.id), sanitizeForFirestore(cleanExam));
    batch.set(doc(db, 'course_exam_keys', cleanExam.id), sanitizeForFirestore(cleanKey));
    await batch.commit();
    return { success: true, exam: cleanExam, answerKey: cleanKey };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, `course_exams/${cleanExam.id}`);
    return { success: false, exam: cleanExam, answerKey: cleanKey, error: e?.message || String(e) };
  }
}

export async function updateCourseExamPublishedToFirestore(
  exam: CourseExam
): Promise<{ success: boolean; error?: string }> {
  const cleanExam = sanitizeCourseExamPayload(exam);
  const path = `course_exams/${cleanExam.id}`;
  try {
    await updateDoc(doc(db, 'course_exams', cleanExam.id), {
      published: Boolean(cleanExam.published),
      updatedAtIso: cleanExam.updatedAtIso,
      updatedAtMs: cleanExam.updatedAtMs
    });
    return { success: true };
  } catch (e: any) {
    const msg = e?.message || String(e);
    if (msg.includes('not-found') || e?.code === 'not-found') {
      try {
        await setDoc(doc(db, 'course_exams', cleanExam.id), sanitizeForFirestore(cleanExam));
        return { success: true };
      } catch (innerErr: any) {
        handleFirestoreError(innerErr, OperationType.WRITE, path);
        return { success: false, error: innerErr?.message || String(innerErr) };
      }
    }
    handleFirestoreError(e, OperationType.UPDATE, path);
    return { success: false, error: msg };
  }
}

export async function deleteCourseExamFromFirestore(examId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = examId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'course_exams', safeId));
    batch.delete(doc(db, 'course_exam_keys', safeId));
    await batch.commit();
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, `course_exams/${safeId}`);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToCourseExams(
  onExamsChange: (exams: CourseExam[]) => void
): () => void {
  const path = 'course_exams';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: CourseExam[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as CourseExam;
          if (data && data.id && data.courseId) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onExamsChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function fetchCourseExamKeysByIds(
  examIds: string[]
): Promise<Record<string, CourseExamAnswerKey>> {
  const unique = Array.from(new Set(examIds.map((id) => id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128)).filter(Boolean)));
  if (unique.length === 0) return {};

  const out: Record<string, CourseExamAnswerKey> = {};
  await Promise.all(
    unique.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, 'course_exam_keys', id));
        if (snap.exists()) {
          const data = snap.data() as CourseExamAnswerKey;
          if (data && data.examId) {
            out[data.examId] = data;
          }
        }
      } catch (e) {
        handleFirestoreError(e, OperationType.GET, `course_exam_keys/${id}`);
      }
    })
  );
  return out;
}

export function subscribeToExamSubmissions(options: {
  studentUid?: string;
  onSubmissionsChange: (submissions: ExamSubmission[]) => void;
}): () => void {
  const path = 'exam_submissions';
  try {
    const q = options.studentUid
      ? query(collection(db, path), where('studentUid', '==', options.studentUid))
      : query(collection(db, path));

    return onSnapshot(
      q,
      (snapshot) => {
        const list: ExamSubmission[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as ExamSubmission;
          if (data && data.id && data.examId && data.studentUid) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.submittedAtMs || 0) - (a.submittedAtMs || 0));
        options.onSubmissionsChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export async function upsertExamSubmissionToFirestore(
  submission: ExamSubmission
): Promise<{ success: boolean; error?: string }> {
  const safeId = String(submission.id || `${submission.examId}__${submission.studentUid}`)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const path = `exam_submissions/${safeId}`;
  try {
    await setDoc(doc(db, 'exam_submissions', safeId), sanitizeForFirestore({ ...submission, id: safeId }));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export async function batchUpsertExamSubmissionsToFirestore(
  submissions: ExamSubmission[]
): Promise<{ success: boolean; error?: string }> {
  if (submissions.length === 0) return { success: true };
  try {
    const CHUNK_SIZE = 400;
    const chunks: ExamSubmission[][] = [];
    for (let i = 0; i < submissions.length; i += CHUNK_SIZE) {
      chunks.push(submissions.slice(i, i + CHUNK_SIZE));
    }
    await Promise.all(
      chunks.map(async (chunk) => {
        const batch = writeBatch(db);
        for (const sub of chunk) {
          const safeId = String(sub.id || `${sub.examId}__${sub.studentUid}`)
            .replace(/[^a-zA-Z0-9_\-]/g, '_')
            .slice(0, 128);
          batch.set(doc(db, 'exam_submissions', safeId), sanitizeForFirestore({ ...sub, id: safeId }));
        }
        await batch.commit();
      })
    );
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, 'exam_submissions');
    return { success: false, error: e?.message || String(e) };
  }
}

export async function deleteExamSubmissionFromFirestore(
  submissionId: string
): Promise<{ success: boolean; error?: string }> {
  const safeId = submissionId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `exam_submissions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'exam_submissions', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

const VALID_LIBRARY_CATEGORIES: LibraryCategoryId[] = [
  'BIBLICAL_TEXTS',
  'OLD_TESTAMENT',
  'NEW_TESTAMENT',
  'HERMENEUTICS',
  'COMMENTARIES_REFERENCE',
  'SYSTEMATIC_THEOLOGY',
  'BIBLICAL_LANGUAGES',
  'CHURCH_HISTORY',
  'PASTORAL_HOMILETICS',
  'MISSIONS_EVANGELISM',
  'CHRISTIAN_ED_LEADERSHIP',
  'APOLOGETICS_ETHICS',
  'DEVOTIONAL_GENERAL'
];

export function sanitizeLibraryBookPayload(book: LibraryBook): LibraryBook {
  const safeId = String(book.id || `lib_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const createdMs = Number.isFinite(book.createdAtMs) && book.createdAtMs > 0 ? book.createdAtMs : now;
  const totalCopies = Number.isFinite(Number(book.totalCopies))
    ? Math.min(10000, Math.max(0, Math.round(Number(book.totalCopies))))
    : 1;
  const rawAvail = Number.isFinite(Number(book.availableCopies))
    ? Math.min(totalCopies, Math.max(0, Math.round(Number(book.availableCopies))))
    : totalCopies;

  const validLangs: LibraryBook['language'][] = ['am', 'en', 'gz', 'el', 'he', 'multi'];
  const validFormats: LibraryBook['format'][] = ['HARDCOVER', 'PAPERBACK', 'REFERENCE_ONLY', 'DIGITAL_PDF', 'AUDIO'];
  const validStatuses: LibraryBook['status'][] = ['AVAILABLE', 'CHECKED_OUT', 'REFERENCE_ONLY', 'RESERVED', 'ARCHIVED'];
  const validConditions: NonNullable<LibraryBook['condition']>[] = ['NEW', 'GOOD', 'FAIR', 'NEEDS_REPAIR'];

  const category = VALID_LIBRARY_CATEGORIES.includes(book.category) ? book.category : 'BIBLICAL_TEXTS';
  const format = validFormats.includes(book.format) ? book.format : 'PAPERBACK';
  const status: LibraryBook['status'] = validStatuses.includes(book.status)
    ? book.status
    : format === 'REFERENCE_ONLY'
    ? 'REFERENCE_ONLY'
    : rawAvail === 0
    ? 'CHECKED_OUT'
    : 'AVAILABLE';

  const out: LibraryBook = {
    id: safeId,
    accessionNo: String(book.accessionNo || `WES-LIB-${safeId.slice(-4)}`).trim().slice(0, 64) || `WES-LIB-${safeId.slice(-4)}`,
    callNumber: String(book.callNumber || '220 / BS').trim().slice(0, 80) || '220 / BS',
    category,
    title: String(book.title || 'Untitled Book').trim().slice(0, 240) || 'Untitled Book',
    author: String(book.author || 'Unknown Author').trim().slice(0, 200) || 'Unknown Author',
    language: validLangs.includes(book.language) ? book.language : 'am',
    format,
    shelfLocation: String(book.shelfLocation || 'Shelf A-1').trim().slice(0, 80) || 'Shelf A-1',
    totalCopies,
    availableCopies: rawAvail,
    status,
    addedBy: String(book.addedBy || 'Library').trim().slice(0, 120) || 'Library',
    createdAtIso: String(book.createdAtIso || new Date(createdMs).toISOString()).slice(0, 64),
    createdAtMs: createdMs,
    updatedAtIso: String(book.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(book.updatedAtMs) && book.updatedAtMs > 0 ? book.updatedAtMs : now
  };

  if (book.deweyCode && String(book.deweyCode).trim()) out.deweyCode = String(book.deweyCode).trim().slice(0, 32);
  if (book.lcClass && String(book.lcClass).trim()) out.lcClass = String(book.lcClass).trim().slice(0, 32);
  if (book.titleEn && String(book.titleEn).trim()) out.titleEn = String(book.titleEn).trim().slice(0, 240);
  if (book.subtitle && String(book.subtitle).trim()) out.subtitle = String(book.subtitle).trim().slice(0, 240);
  if (book.coAuthors && String(book.coAuthors).trim()) out.coAuthors = String(book.coAuthors).trim().slice(0, 200);
  if (book.publisher && String(book.publisher).trim()) out.publisher = String(book.publisher).trim().slice(0, 160);
  if (book.publicationYear && String(book.publicationYear).trim()) out.publicationYear = String(book.publicationYear).trim().slice(0, 16);
  if (book.edition && String(book.edition).trim()) out.edition = String(book.edition).trim().slice(0, 64);
  if (book.isbn && String(book.isbn).trim()) out.isbn = String(book.isbn).trim().slice(0, 32);
  if (typeof book.pages === 'number' && Number.isFinite(book.pages) && book.pages >= 0) {
    out.pages = Math.min(50000, Math.round(book.pages));
  }
  if (book.condition && validConditions.includes(book.condition)) out.condition = book.condition;
  if (Array.isArray(book.subjects) && book.subjects.length > 0) {
    const cleanSubs = book.subjects.map((s) => String(s || '').trim().slice(0, 80)).filter(Boolean).slice(0, 10);
    if (cleanSubs.length > 0) out.subjects = cleanSubs;
  }
  if (book.description && String(book.description).trim()) out.description = String(book.description).trim().slice(0, 1200);
  if (book.resourceUrl && /^https?:\/\//i.test(String(book.resourceUrl).trim())) {
    out.resourceUrl = String(book.resourceUrl).trim().slice(0, 500);
  }
  if (book.donorOrSource && String(book.donorOrSource).trim()) out.donorOrSource = String(book.donorOrSource).trim().slice(0, 160);
  if (book.acquiredDate && String(book.acquiredDate).trim()) out.acquiredDate = String(book.acquiredDate).trim().slice(0, 32);
  if (book.courseTags && String(book.courseTags).trim()) out.courseTags = String(book.courseTags).trim().slice(0, 120);

  return out;
}

export async function upsertLibraryBookToFirestore(book: LibraryBook): Promise<{ success: boolean; book: LibraryBook; error?: string }> {
  const payload = sanitizeLibraryBookPayload(book);
  const path = `library_books/${payload.id}`;
  try {
    await setDoc(doc(db, 'library_books', payload.id), payload);
    return { success: true, book: payload };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return { success: false, book: payload, error: e?.message || String(e) };
  }
}

export async function batchUpsertLibraryBooksToFirestore(books: LibraryBook[]): Promise<{ success: boolean; books: LibraryBook[]; error?: string }> {
  const cleaned = books.map(sanitizeLibraryBookPayload);
  if (cleaned.length === 0) return { success: true, books: [] };
  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < cleaned.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      cleaned.slice(i, i + CHUNK_SIZE).forEach((b) => {
        batch.set(doc(db, 'library_books', b.id), b);
      });
      await batch.commit();
    }
    return { success: true, books: cleaned };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, 'library_books');
    return { success: false, books: cleaned, error: e?.message || String(e) };
  }
}

export async function deleteLibraryBookFromFirestore(bookId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = bookId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `library_books/${safeId}`;
  try {
    await deleteDoc(doc(db, 'library_books', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToLibraryBooks(
  onBooksChange: (books: LibraryBook[]) => void
): () => void {
  const path = 'library_books';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: LibraryBook[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as LibraryBook;
          if (data && data.id && data.title) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onBooksChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

export function sanitizeLibraryLoanPayload(loan: LibraryLoan): LibraryLoan {
  const safeId = String(loan.id || `loan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const now = Date.now();
  const createdMs = Number.isFinite(loan.createdAtMs) && loan.createdAtMs > 0 ? loan.createdAtMs : now;
  const borrowerType: LibraryLoan['borrowerType'] =
    loan.borrowerType === 'TEACHER' || loan.borrowerType === 'STAFF' ? loan.borrowerType : 'STUDENT';
  const status: LibraryLoan['status'] =
    loan.status === 'RETURNED' || loan.status === 'OVERDUE' ? loan.status : 'BORROWED';

  const out: LibraryLoan = {
    id: safeId,
    bookId: String(loan.bookId || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128) || 'unknown_book',
    accessionNo: String(loan.accessionNo || 'WES-LIB').trim().slice(0, 64) || 'WES-LIB',
    callNumber: String(loan.callNumber || '220 / BS').trim().slice(0, 80) || '220 / BS',
    bookTitle: String(loan.bookTitle || 'Book').trim().slice(0, 240) || 'Book',
    borrowerType,
    borrowerId: String(loan.borrowerId || 'unknown').trim().slice(0, 128) || 'unknown',
    borrowerName: String(loan.borrowerName || 'Borrower').trim().slice(0, 160) || 'Borrower',
    borrowedAtDate: String(loan.borrowedAtDate || new Date(now).toISOString().slice(0, 10)).slice(0, 32),
    dueDate: String(loan.dueDate || new Date(now + 14 * 86400000).toISOString().slice(0, 10)).slice(0, 32),
    status,
    issuedBy: String(loan.issuedBy || 'Library').trim().slice(0, 120) || 'Library',
    createdAtIso: String(loan.createdAtIso || new Date(createdMs).toISOString()).slice(0, 64),
    createdAtMs: createdMs,
    updatedAtIso: String(loan.updatedAtIso || new Date(now).toISOString()).slice(0, 64),
    updatedAtMs: Number.isFinite(loan.updatedAtMs) && loan.updatedAtMs > 0 ? loan.updatedAtMs : now
  };

  if (loan.borrowerCode && String(loan.borrowerCode).trim()) out.borrowerCode = String(loan.borrowerCode).trim().slice(0, 64);
  if (loan.program === 'Degree' || loan.program === 'Diploma') out.program = loan.program;
  if (loan.borrowerPhone && String(loan.borrowerPhone).trim()) out.borrowerPhone = String(loan.borrowerPhone).trim().slice(0, 32);
  if (loan.returnedAtDate && String(loan.returnedAtDate).trim()) out.returnedAtDate = String(loan.returnedAtDate).trim().slice(0, 32);
  if (loan.notes && String(loan.notes).trim()) out.notes = String(loan.notes).trim().slice(0, 400);
  if (loan.returnedTo && String(loan.returnedTo).trim()) out.returnedTo = String(loan.returnedTo).trim().slice(0, 120);
  return out;
}

export async function upsertLibraryLoanAndBookInFirestore(
  loan: LibraryLoan,
  updatedBook?: LibraryBook
): Promise<{ success: boolean; loan: LibraryLoan; error?: string }> {
  const payload = sanitizeLibraryLoanPayload(loan);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'library_loans', payload.id), payload);
    if (updatedBook) {
      const cleanBook = sanitizeLibraryBookPayload(updatedBook);
      batch.set(doc(db, 'library_books', cleanBook.id), cleanBook);
    }
    await batch.commit();
    return { success: true, loan: payload };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.WRITE, `library_loans/${payload.id}`);
    return { success: false, loan: payload, error: e?.message || String(e) };
  }
}

export async function deleteLibraryLoanFromFirestore(loanId: string): Promise<{ success: boolean; error?: string }> {
  const safeId = loanId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  const path = `library_loans/${safeId}`;
  try {
    await deleteDoc(doc(db, 'library_loans', safeId));
    return { success: true };
  } catch (e: any) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return { success: false, error: e?.message || String(e) };
  }
}

export function subscribeToLibraryLoans(
  onLoansChange: (loans: LibraryLoan[]) => void
): () => void {
  const path = 'library_loans';
  try {
    const q = query(collection(db, path));
    return onSnapshot(
      q,
      (snapshot) => {
        const list: LibraryLoan[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as LibraryLoan;
          if (data && data.id && data.bookId) {
            list.push(data);
          }
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        onLoansChange(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
    return () => {};
  }
}

