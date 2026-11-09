import { getChatGPTUser, chatGPTSignInPath } from "./chatgpt-auth";
import Dashboard from "./dashboard";
export const dynamic = "force-dynamic";
export default async function Home() {
  const user = await getChatGPTUser();
  if (!user)
    return (
      <main className="login">
        <div className="login-mark">余</div>
        <p className="eyebrow">DAILY BALANCE</p>
        <h1>每一天，都算数。</h1>
        <p>
          你的饮食、生活与体重记录，
          <br />
          在这里慢慢连成一条清晰的路。
        </p>
        <a
          className="primary login-button"
          href={chatGPTSignInPath("/")}
          target="_top"
        >
          使用 ChatGPT 登录 <span>↗</span>
        </a>
        <small>私人减脂手记 · 仅网站所有者可访问</small>
      </main>
    );
  return <Dashboard userId={user.userId} />;
}
