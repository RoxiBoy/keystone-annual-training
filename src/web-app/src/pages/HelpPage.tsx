import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui';

const faqs = [
  {
    question: 'I lost my access code.',
    answer:
      'Call the Keystone office. A staff member can read your current code to you. Never share your code with another caregiver.',
  },
  {
    question: 'Can I pause a video and come back later?',
    answer:
      'Yes. Your last position is saved on the server, so you can resume on another device. In preview mode, progress stays in this browser.',
  },
  {
    question: 'What happens if I fail the Knowledge Check?',
    answer:
      'You will see your score and the topics to review. After the cooldown, you can retake it. Forms unlock only after a passing attempt.',
  },
  {
    question: 'Why can I not open the forms yet?',
    answer:
      'The forms unlock after a passing Knowledge Check. If the Knowledge Check is not configured, the office will let you know when it is ready.',
  },
  {
    question: 'Can I change a form after I submit it?',
    answer:
      'Submitted forms are locked. If something is wrong, call the Keystone office. The office can ask you to submit a corrected version, which is stored as a new version.',
  },
  {
    question: 'Is my health information emailed?',
    answer:
      'No. Email only contains status and links. Health answers stay in restricted SharePoint lists and are visible to the training team.',
  },
];

export function HelpPage() {
  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Support"
        title="Employee help"
        description="Answers to the questions the office hears most often."
      />

      <div className="dashboard-grid">
        <section className="card">
          <div className="card-heading">
            <div>
              <p className="eyebrow">FAQ</p>
              <h2>Common questions</h2>
            </div>
          </div>
          <dl className="faq-list">
            {faqs.map((faq) => (
              <div key={faq.question}>
                <dt>{faq.question}</dt>
                <dd>{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </section>

        <aside className="stack">
          <section className="card card-soft">
            <h2>Contact the office</h2>
            <p className="muted">
              The office phone number and email will appear here once the training contacts are
              confirmed. Until then, use the number on your assignment notice.
            </p>
            <Link className="text-link" to="/">
              Back to dashboard
            </Link>
          </section>
          <section className="card card-soft">
            <h2>Privacy</h2>
            <p className="muted">
              The app collects only what the training record needs: employee identity, training
              progress, quiz attempts, form responses, and certificate data. Health forms are
              restricted to the training team.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
