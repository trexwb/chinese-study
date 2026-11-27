import { useEffect, useState } from 'react';
import './styles.css';
import { useStudy } from './useStudy.js';
import { Icon, Sheet, Segmented } from './ui.jsx';
import Home from './screens/Home.jsx';
import Learn from './screens/Learn.jsx';
import Practice from './screens/Practice.jsx';
import Exam from './screens/Exam.jsx';
import Writing from './screens/Writing.jsx';
import Lab from './screens/Lab.jsx';

const tabs = [
  { id: 'home', label: '今日', icon: 'sun' },
  { id: 'learn', label: '学习', icon: 'book' },
  { id: 'practice', label: '训练', icon: 'cards' },
  { id: 'exam', label: '模拟', icon: 'trophy' },
  { id: 'writing', label: '作文', icon: 'pen' },
  { id: 'lab', label: '速查', icon: 'compass' },
];

function Settings({ open, onClose, data, actions }) {
  const learned = Object.keys(data.classicProgress).length;
  const mastered = data.mistakes.filter((item) => item.mastered).length;
  const drafts = Object.keys(data.drafts).length;
  const writings = Object.keys(data.writingDone).length;

  return (
    <Sheet open={open} onClose={onClose} title="设置">
      <div className="settings-body">
        <div className="setting-block">
          <div className="setting-label">
            <strong>学段</strong>
            <span>决定课文、古诗文、练习与试卷的默认范围</span>
          </div>
          <Segmented
            ariaLabel="切换学段"
            options={[
              { value: '全部', label: '全部' },
              { value: '初中', label: '初中' },
              { value: '高中', label: '高中' },
            ]}
            value={data.settings.stage}
            onChange={(stage) => actions.updateSettings({ stage })}
          />
        </div>

        <div className="setting-block">
          <div className="setting-label">
            <strong>每日 XP 目标</strong>
            <span>决定首页进度环，完成清单即可达成</span>
          </div>
          <div className="goal-options">
            {[15, 30, 50, 80].map((goal) => (
              <button
                type="button"
                key={goal}
                className={data.settings.dailyGoal === goal ? 'active' : ''}
                onClick={() => actions.updateSettings({ dailyGoal: goal })}
              >
                {goal}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-block">
          <div className="setting-label">
            <strong>我的学习数据</strong>
            <span>只保存在这台设备上，不会上传</span>
          </div>
          <div className="data-grid">
            <div><strong>{learned}</strong><span>默写过的古诗文</span></div>
            <div><strong>{data.mistakes.length - mastered}</strong><span>待攻克错题</span></div>
            <div><strong>{mastered}</strong><span>已掌握错题</span></div>
            <div><strong>{drafts}</strong><span>练笔草稿</span></div>
            <div><strong>{writings}</strong><span>完成练笔</span></div>
            <div><strong>{data.examHistory.length}</strong><span>模拟卷成绩</span></div>
            <div><strong>{data.xp}</strong><span>XP</span></div>
            <div><strong>{data.streak}</strong><span>连续天数</span></div>
            <div><strong>{Object.keys(data.days).length}</strong><span>学习过天数</span></div>
          </div>
        </div>

        <div className="about-block">
          <p><strong>语文小站</strong> · 离线可用</p>
          <p>内置古诗文与课文精讲、字词句与阅读专项训练、中考/高考模拟卷、作文题库与练笔、文化常识等知识速查。朗读由系统语音提供，学习记录只写在本机 localStorage（chinese-study-v1）。</p>
        </div>

        <button
          type="button"
          className="danger-button"
          onClick={() => {
            if (window.confirm('确定要清除全部学习记录吗？默写进度、错题本、练笔草稿和模拟成绩都会删除，这个操作不能撤销。')) {
              actions.resetProgress();
            }
          }}
        >
          <Icon name="trash" size={17} /> 清除学习记录
        </button>
        <p className="form-note">清除后学段与每日目标设置会保留，学习内容重新开始。</p>
      </div>
    </Sheet>
  );
}

export default function App() {
  const study = useStudy();
  const [tab, setTab] = useState('home');
  const [intent, setIntent] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [tab]);

  // 跨页跳转：navigate('lab', { mistakeId })；intent 带 nonce 便于同一目标连续触发。
  function navigate(nextTab, nextIntent) {
    setTab(nextTab);
    setIntent(nextIntent ? { ...nextIntent, nonce: Date.now() } : null);
  }

  return (
    <div className="app-shell">
      <main className="app-main" key={tab}>
        {tab === 'home' && (
          <Home
            data={study.data}
            todayData={study.todayData}
            liveStreak={study.liveStreak}
            onNavigate={navigate}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
        {tab === 'learn' && <Learn data={study.data} actions={study} intent={intent} />}
        {tab === 'practice' && <Practice data={study.data} actions={study} intent={intent} />}
        {tab === 'exam' && <Exam data={study.data} actions={study} intent={intent} />}
        {tab === 'writing' && <Writing data={study.data} actions={study} intent={intent} />}
        {tab === 'lab' && <Lab data={study.data} actions={study} intent={intent} />}
      </main>

      <nav className="tabbar" aria-label="主导航">
        {tabs.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`tab ${tab === item.id ? 'active' : ''}`}
            onClick={() => { if (tab !== item.id) setIntent(null); setTab(item.id); }}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            <span className="tab-icon"><Icon name={item.icon} size={21} /></span>
            <span>{item.label}</span>
            {tab === item.id && <i className="tab-dot" />}
          </button>
        ))}
      </nav>

      <Settings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        data={study.data}
        actions={study}
      />
    </div>
  );
}
