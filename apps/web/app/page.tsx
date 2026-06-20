import Link from "next/link";
import { Button } from "@mui/material";

export default function HomePage() {
  return (
    <main className="page">
      <section className="hero">
        <p className="eyebrow">Restart draft</p>
        <h1>Persona Agent</h1>
        <p className="lede">
          上传真实对话，绑定说话人，审查态度卡片，再把学习对象的判断方式迁移到当前问题。
        </p>
        <Button LinkComponent={Link} href="/workspaces/new" sx={{ mt: 3 }} variant="contained">
          Open workspace
        </Button>
      </section>

      <section className="workflow" aria-label="MVP workflow">
        {[
          "上传对话",
          "绑定说话人",
          "审查态度卡片",
          "提出新问题",
          "查看证据边界"
        ].map((step, index) => (
          <article className="workflow-step" key={step}>
            <span>{index + 1}</span>
            <h2>{step}</h2>
          </article>
        ))}
      </section>

      <section className="panel">
        <h2>当前工程状态</h2>
        <p>
          旧 Spec Kit 产物和旧业务实现已移除。下一步应基于 <code>PRD.md</code>{" "}
          重新生成规格、合同和第一条可演示的 Judgment Transfer Console 链路。
        </p>
      </section>
    </main>
  );
}
