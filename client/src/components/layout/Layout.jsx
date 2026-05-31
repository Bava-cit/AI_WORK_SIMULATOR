import { useContext, useState } from 'react';
import Sidebar from './Sidebar';
import styles from './Layout.module.css';
import { WorkplaceContext } from '../../context/workplaceContextObject';
import { FiMenu, FiTrendingUp } from 'react-icons/fi';

const formatSkill = (skill) => skill
  .replace(/([A-Z])/g, ' $1')
  .replace(/^./, (letter) => letter.toUpperCase());

const Layout = ({ children }) => {
  const { roleContext, connected } = useContext(WorkplaceContext);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem('main_sidebar_collapsed') === 'true';
  });
  const [showSkills, setShowSkills] = useState(false);

  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('main_sidebar_collapsed', String(next));
      return next;
    });
  };

  return (
    <div className={styles.layout}>
      <Sidebar collapsed={sidebarCollapsed} />
      <main className={styles.mainContent}>
        <div className={styles.topbar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button 
              className={styles.sidebarToggle} 
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            >
              <FiMenu />
            </button>
            <div>
              <span className={styles.topbarEyebrow}>AI Workplace Simulator</span>
              <h2>{roleContext?.activeRole?.label || 'Workspace Overview'}</h2>
            </div>
          </div>
          <div className={styles.topbarActions}>
            <div className={styles.skillsDropdownContainer}>
              <button 
                className={styles.skillsBtn} 
                onClick={() => setShowSkills(!showSkills)}
                title="View Skill Growth"
              >
                <FiTrendingUp />
                <span>Skill Growth</span>
              </button>
              {showSkills && (
                <div className={styles.skillsDropdown}>
                  <div className={styles.dropdownHeader}>
                    <h3>{roleContext?.activeRole?.label} Skill Growth</h3>
                  </div>
                  <div className={styles.dropdownBody}>
                    {Object.entries(roleContext?.skillGraph || {}).map(([skill, value]) => (
                      <div key={skill} className={styles.skillItem}>
                        <div className={styles.skillHeader}>
                          <span>{formatSkill(skill)}</span>
                          <span>{value}/100</span>
                        </div>
                        <div className={styles.progressBar}>
                          <div className={styles.progressFill} style={{ width: `${value}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <span className={styles.syncStatus}>
              <i className={connected ? styles.connectedDot : styles.offlineDot}></i>
              {connected ? 'Live' : 'Fallback'}
            </span>
          </div>
        </div>
        <div className={styles.contentArea}>
          {children}
        </div>
      </main>
    </div>
  );
};

export default Layout;
