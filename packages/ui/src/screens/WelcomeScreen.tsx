import { Primary } from '../components/Buttons';
import { Empty } from '../components/Empty';
import { Hero } from '../components/Hero';
import { Icon } from '../components/Icon';

export function WelcomeScreen({ onChooseFolder }: { onChooseFolder: () => void }) {
  // Nothing can be dragged onto a phone app.
  const phone = !!window.sorta.device;
  return (
    <>
      <Hero
        label="Welcome to Sorta"
        heading="Make room for what matters."
        sub="A calmer way to review your files."
      />
      <Empty
        emblem
        icon="folder"
        title="Start with a folder."
        text="Swipe through photos, videos and documents, or compare similar files. Nothing is deleted without confirmation."
      >
        <div className="drop-target">
          <Icon name="folder" />
          <h4>{phone ? 'Add your photos or a folder' : 'Drop a folder here'}</h4>
          <p>
            {phone
              ? 'Choose what Sorta may look at on this phone.'
              : 'Or choose a folder from your computer.'}
          </p>
          <Primary onClick={onChooseFolder}>Choose folder</Primary>
        </div>
        <span className="demo-label">Everything stays on this device.</span>
      </Empty>
    </>
  );
}
