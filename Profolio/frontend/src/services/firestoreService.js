// frontend/src/services/firestoreService.js

import { db } from '../firebaseConfig';
import { doc, getDoc, setDoc, collection, query, where, getDocs, addDoc, updateDoc, deleteDoc } from 'firebase/firestore';

// CRITICAL FIX: Add a reliable fallback URL. 
// If VITE_S3_UPLOAD_SERVER_URL is undefined (which is likely the case), 
// it will default to the expected port.
const S3_UPLOAD_SERVER_URL = import.meta.env.VITE_S3_UPLOAD_SERVER_URL || 'http://localhost:3001';

// --- New: S3 Image Upload Function (via custom backend) ---

/**
 * Uploads a file to the custom Node.js server, which then sends it to S3, and returns the public URL.
 * @param {File} file - The file object to upload.
 * @param {string} uid - The user's ID (used for folder path).
 * @param {string} type - 'profile' or 'banner' (used for file naming).
 */
export const uploadFile = async (file, uid, type) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', uid);
    formData.append('fileType', type);
    
    // Use the reliable, absolute URL
    const uploadUrl = `${S3_UPLOAD_SERVER_URL}/api/upload-s3`; 

    // 1. Send POST request to the custom backend server
    const response = await fetch(uploadUrl, {
        method: 'POST',
        body: formData,
    });

    if (!response.ok) {
        // Handle server-side errors
        const errorText = await response.text();
        let errorMessage = `Upload failed with status ${response.status}.`;
        
        try {
            const errorData = JSON.parse(errorText);
            errorMessage = errorData.message || errorMessage;
        } catch {
            errorMessage = errorText || errorMessage;
        }

        throw new Error(errorMessage);
    }
    
    // 2. Success: Parse the JSON response containing the S3 URL
    const data = await response.json();
    return data.url; // Returns the public S3 URL
};

// --- Keep all existing Firestore functions unchanged ---

/**
 * Fetches the specific user's profile data.
 */
export const getUserProfile = async (uid) => {
  if (!uid) return null;
  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);
  
  if (userSnap.exists()) {
    return userSnap.data();
  }
  return null;
};

/**
 * Updates the user's profile data (saves S3 URLs received from uploadFile).
 */
export const updateProfile = async (uid, profileData) => {
  if (!uid) throw new Error("User ID is required for updating profile.");
  const userRef = doc(db, 'users', uid);
  await updateDoc(userRef, profileData);
};


// --- Project Management Functions ---

const projectsCollection = collection(db, 'projects');

/**
 * Fetches all projects for the current user.
 */
export const getProjects = async (uid) => {
  if (!uid) return [];
  const q = query(projectsCollection, where('userId', '==', uid));
  const querySnapshot = await getDocs(q);
  
  const projects = [];
  querySnapshot.forEach((doc) => {
    projects.push({ id: doc.id, ...doc.data() });
  });
  return projects;
};

/**
 * Adds a new project.
 */
export const addProject = async (uid, projectData) => {
  const newProject = {
    ...projectData,
    userId: uid, // Link the project to the user
    createdAt: new Date(),
  };
  const docRef = await addDoc(projectsCollection, newProject);
  return { id: docRef.id, ...newProject };
};

/**
 * Updates an existing project.
 */
export const updateProject = async (projectId, projectData) => {
  const projectRef = doc(db, 'projects', projectId);
  await updateDoc(projectRef, projectData);
};

/**
 * Deletes a project.
 */
export const deleteProject = async (projectId) => {
  const projectRef = doc(db, 'projects', projectId);
  await deleteDoc(projectRef);
};

/**
 * Finds a user's profile based on their public username (used for PortfolioView).
 */
export const getProfileByUsername = async (username) => {
  if (!username) return null;
  
  const q = query(collection(db, 'users'), where('username', '==', username.toLowerCase()));
  
  const querySnapshot = await getDocs(q);
  
  if (querySnapshot.empty) {
    return null; // User not found
  }
  
  const userDoc = querySnapshot.docs[0];
  
  return userDoc.data();
};

/**
 * Ensures a user document exists in Firestore upon first login (Google Auth).
 */
export const ensureUserProfileExists = async (user) => {
  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    // If the user is new, create a detailed default profile document
    await setDoc(userRef, {
      uid: user.uid,
      email: user.email,
      username: user.displayName.toLowerCase().replace(/\s/g, ''),
      
      // BASIC INFO
      name: user.displayName,
      title: 'Aspiring Developer',
      tagline: 'Building digital experiences with modern web technologies.',
      bio: `Hello! I'm ${user.displayName}, and this is my portfolio.`,
      location: 'City, Country',
      
      // CONTACT / SOCIAL
      phone: '',
      github: `https://github.com/${user.displayName.toLowerCase().replace(/\s/g, '-')}`,
      linkedin: '',
      twitter: '',
      
      // IMAGES (Defaults/Placeholders)
      profilePicUrl: '', // Will be updated by uploadFile
      bannerUrl: '', // Will be updated by uploadFile

      // SKILLS (Array of strings for quick display)
      skills: ['React', 'JavaScript', 'HTML/CSS', 'MongoDB'],

      // EDUCATION (Array of objects)
      education: [],
      
      // EXPERIENCE (Array of objects)
      experience: [],
      
      createdAt: new Date(),
    });
  }
  return (await getDoc(userRef)).data();
};