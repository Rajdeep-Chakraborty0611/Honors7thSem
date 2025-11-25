import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
// CRITICAL: Import necessary CRUD functions and upload utility
import { addProject, getProjects, updateProject, deleteProject, uploadFile } from '../../services/firestoreService';
import styles from './ProjectsManager.module.css'; // Reusing styling conventions

const initialProjectState = {
    title: '',
    description: '',
    github: '',
    demo: '',
    tags: [],
    imageUrl: '',
};

const ProjectsManager = () => {
    const { currentUser } = useAuth();

    const [projects, setProjects] = useState([]);
    const [currentProject, setCurrentProject] = useState(initialProjectState);
    const [editingId, setEditingId] = useState(null); // ID of the project being edited
    const [newTag, setNewTag] = useState('');
    const [imageFile, setImageFile] = useState(null); // State for new file object
    const [message, setMessage] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [loading, setLoading] = useState(true);

    // 1. Fetch projects on load
    useEffect(() => {
        const fetchUserProjects = async () => {
            if (currentUser?.uid) {
                try {
                    setLoading(true);
                    const userProjects = await getProjects(currentUser.uid);
                    setProjects(userProjects);
                } catch (error) {
                    setMessage(`Error fetching projects: ${error.message}`);
                } finally {
                    setLoading(false);
                }
            }
        };
        fetchUserProjects();
    }, [currentUser]);

    // Handle input changes for project fields
    const handleChange = (e) => {
        const { name, value } = e.target;
        setCurrentProject(prev => ({ ...prev, [name]: value }));
    };

    // Handle image file selection
    const handleImageChange = (e) => {
        if (e.target.files[0]) {
            setImageFile(e.target.files[0]);
            setMessage(`Image selected: ${e.target.files[0].name}`);
        } else {
            setImageFile(null);
            setMessage('No image selected.');
        }
    };
    
    // Handle tag input and addition
    const handleAddTag = (e) => {
        e.preventDefault();
        const tag = newTag.trim();
        if (tag && !currentProject.tags.includes(tag)) {
            setCurrentProject(prev => ({
                ...prev,
                tags: [...prev.tags, tag]
            }));
            setNewTag('');
        }
    };

    // Handle tag removal
    const handleRemoveTag = (tagToRemove) => {
        setCurrentProject(prev => ({
            ...prev,
            tags: prev.tags.filter(tag => tag !== tagToRemove)
        }));
    };

    // Load data into form for editing
    const handleEditStart = (project) => {
        setEditingId(project.id);
        setCurrentProject({ 
            ...project,
            tags: project.tags || [] // Ensure tags are an array
        });
        setImageFile(null); // Clear file input when starting edit
        setMessage('');
    };

    // Reset form to initial state
    const handleCancelEdit = () => {
        setEditingId(null);
        setCurrentProject(initialProjectState);
        setImageFile(null);
        setMessage('');
    };
    
    // Handle form submission (Add or Update)
    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);
        setMessage('');

        if (!currentUser?.uid) {
            setMessage('Error: User not authenticated.');
            setIsSubmitting(false);
            return;
        }
        
        try {
            if (editingId) {
                // --- UPDATE LOGIC ---
                await updateProject(editingId, currentProject, imageFile);
                
                // Update local list with potentially new image URL
                const updatedProjectList = projects.map(p => 
                    p.id === editingId ? { ...currentProject, id: editingId, imageUrl: currentProject.imageUrl } : p
                );
                setProjects(updatedProjectList);
                setMessage('Project updated successfully!');

            } else {
                // --- ADD LOGIC ---
                // addProject function handles the image upload internally
                const addedProject = await addProject(currentUser.uid, currentProject, imageFile);
                
                // Add new project to local list
                setProjects(prev => [...prev, addedProject]);
                setMessage('Project added successfully!');
            }
        } catch (error) {
            console.error('Failed to save project:', error);
            setMessage(`Error saving project: ${error.message}`);
        } finally {
            // Reset state
            handleCancelEdit();
            setIsSubmitting(false);
        }
    };

    // Handle project deletion
    const handleDelete = async (idToDelete) => {
        if (window.confirm('Are you sure you want to delete this project?')) {
            setIsSubmitting(true);
            try {
                await deleteProject(idToDelete);
                setProjects(prev => prev.filter(p => p.id !== idToDelete));
                setMessage('Project deleted successfully!');
                handleCancelEdit(); // Clear form if current project was deleted
            } catch (error) {
                console.error('Failed to delete project:', error);
                setMessage(`Error deleting project: ${error.message}`);
            } finally {
                setIsSubmitting(false);
            }
        }
    };
    
    if (loading) return <h1 className={styles.loadingMessage}>Loading Projects...</h1>;


    return (
        <div className={styles.projectEditorContainer}>
            <h1 className={styles.title}>{editingId ? 'Edit Project' : 'Add New Project'}</h1>
            <p className={styles.subtitle}>
                {editingId ? 'Modify project details and image.' : 'Add a new project to showcase your work.'}
            </p>

            {message && (
                <p className={`${styles.message} ${message.includes('Error') ? styles.error : styles.success}`}>
                    {message}
                </p>
            )}

            <form onSubmit={handleSubmit} className={styles.projectForm}>
                <div className={styles.formGroup}>
                    <label htmlFor="title" className={styles.formLabel}>Project Title</label>
                    <input
                        type="text"
                        id="title"
                        name="title"
                        value={currentProject.title}
                        onChange={handleChange}
                        className={styles.formInput}
                        required
                    />
                </div>

                <div className={styles.formGroup}>
                    <label htmlFor="description" className={styles.formLabel}>Description</label>
                    <textarea
                        id="description"
                        name="description"
                        value={currentProject.description}
                        onChange={handleChange}
                        className={styles.formTextarea}
                        required
                    />
                </div>

                {/* Project Image Upload */}
                <div className={styles.formGroup}>
                    <label htmlFor="projectImage" className={styles.formLabel}>Project Image (for carousel)</label>
                    <input
                        type="file"
                        id="projectImage"
                        accept="image/*"
                        onChange={handleImageChange}
                        className={styles.formInput}
                    />
                    {(currentProject.imageUrl || imageFile) && (
                        <small className={styles.imagePreviewText}>
                            Current Image: {imageFile ? imageFile.name : 'Uploaded'}
                            {currentProject.imageUrl && (
                                <a href={currentProject.imageUrl} target="_blank" rel="noopener noreferrer" style={{marginLeft: '10px', color: 'var(--color-accent-blue)'}}>View Existing</a>
                            )}
                        </small>
                    )}
                </div>


                <div className={styles.formGroup}>
                    <label htmlFor="github" className={styles.formLabel}>GitHub URL</label>
                    <input
                        type="url"
                        id="github"
                        name="github"
                        value={currentProject.github}
                        onChange={handleChange}
                        className={styles.formInput}
                        placeholder="https://github.com/your-project"
                    />
                </div>

                <div className={styles.formGroup}>
                    <label htmlFor="demo" className={styles.formLabel}>Live Demo URL (Optional)</label>
                    <input
                        type="url"
                        id="demo"
                        name="demo"
                        value={currentProject.demo}
                        onChange={handleChange}
                        className={styles.formInput}
                        placeholder="https://your-live-demo.com"
                    />
                </div>

                <div className={styles.formGroup}>
                    <label htmlFor="tags" className={styles.formLabel}>Technologies / Tags</label>
                    <div className={styles.tagInputContainer}>
                        <input
                            type="text"
                            id="tags"
                            value={newTag}
                            onChange={(e) => setNewTag(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleAddTag(e)}
                            placeholder="Add a tag (e.g., React, Node.js)"
                            className={styles.formInput}
                        />
                        <button type="button" onClick={handleAddTag} className={styles.addTagButton}>Add</button>
                    </div>
                    <div className={styles.tagList}>
                        {currentProject.tags.map((tag, index) => (
                            <span key={index} className={styles.tag}>
                                {tag}
                                <button type="button" onClick={() => handleRemoveTag(tag)} className={styles.tagRemoveButton}>&times;</button>
                            </span>
                        ))}
                    </div>
                </div>

                <div className={styles.buttonGroup}>
                    <button type="submit" className={styles.saveButton} disabled={isSubmitting}>
                        {isSubmitting ? 'Saving...' : (editingId ? 'Update Project' : 'Add Project')}
                    </button>
                    {editingId && (
                        <>
                            <button type="button" onClick={handleCancelEdit} className={styles.cancelButton} disabled={isSubmitting}>
                                Cancel Edit
                            </button>
                            <button type="button" onClick={() => handleDelete(editingId)} className={styles.deleteButton} disabled={isSubmitting}>
                                Delete Project
                            </button>
                        </>
                    )}
                </div>
            </form>
            
            <hr style={{margin: '40px 0', borderColor: 'var(--color-border-dark)'}}/>

            <h2 className={styles.sectionTitle}>Your Current Projects</h2>
            <div className={styles.projectList}>
                {projects.length === 0 && !loading ? (
                    <p className={styles.subtitle}>No projects added yet. Use the form above.</p>
                ) : (
                    projects.map(project => (
                        <div key={project.id} className={styles.projectListItem}>
                            <span style={{flexGrow: 1}}>{project.title}</span>
                            <div className={styles.projectItemActions}>
                                <button 
                                    onClick={() => handleEditStart(project)}
                                    className={styles.editProjectButton}
                                >
                                    Edit
                                </button>
                                <button 
                                    onClick={() => handleDelete(project.id)}
                                    className={styles.deleteProjectButton}
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default ProjectsManager;