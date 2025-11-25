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
 * @param {string} type - 'profile', 'banner', or 'project' (used for file naming and folder).
 * @param {string} [itemId] - Optional. For 'project' type, this is the projectId.
 */
export const uploadFile = async (file, uid, type, itemId = null) => { // Added itemId parameter
    const formData = new FormData();
    formData.append('file', file);
    formData.append('userId', uid);
    formData.append('fileType', type);
    if (itemId) { // Append itemId if provided (for projects)
      formData.append('itemId', itemId);
    }
    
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
 * @param {string} uid - User ID
 * @param {object} projectData - Data for the new project
 * @param {File | null} imageFile - Optional image file for the project
 */
export const addProject = async (uid, projectData, imageFile = null) => {
    let newProject = {
        ...projectData,
        userId: uid, // Link the project to the user
        createdAt: new Date(),
        imageUrl: '', // Initialize imageUrl
    };

    // First, add the project to get its ID
    const docRef = await addDoc(projectsCollection, newProject);
    const projectId = docRef.id;

    // If an image file is provided, upload it using the new projectId
    if (imageFile) {
        const imageUrl = await uploadFile(imageFile, uid, 'project', projectId);
        // Update the project with the image URL
        await updateDoc(docRef, { imageUrl: imageUrl });
        newProject.imageUrl = imageUrl; // Update local object for return
    }
    
    return { id: projectId, ...newProject };
};

/**
 * Updates an existing project.
 * @param {string} projectId - ID of the project to update
 * @param {object} projectData - Updated data for the project
 * @param {File | null} imageFile - Optional new image file for the project
 */
export const updateProject = async (projectId, projectData, imageFile = null) => {
    const projectRef = doc(db, 'projects', projectId);
    let updatedData = { ...projectData };

    if (imageFile) {
        const imageUrl = await uploadFile(imageFile, projectData.userId, 'project', projectId);
        updatedData.imageUrl = imageUrl;
    } else if (projectData.imageUrl === undefined) { 
        // If imageFile is null and imageUrl is explicitly set to undefined (meaning it was removed)
        updatedData.imageUrl = ''; // Ensure it's explicitly set to an empty string
    }

    await updateDoc(projectRef, updatedData);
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