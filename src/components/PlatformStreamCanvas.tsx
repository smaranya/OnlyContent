"use client";

import { useEffect, useRef, useState } from "react";

interface NodeParticle {
  pathIndex: number;
  progress: number;
  speed: number;
  size: number;
  alpha: number;
}

const SOURCES = [
  { id: "youtube", label: "YouTube", color: "#ef4444", icon: <><path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" /><polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" /></> },
  { id: "instagram", label: "Insta", color: "#e879f9", icon: <><rect x="2" y="2" width="20" height="20" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" y1="6.5" x2="17.51" y2="6.5" /></> },
  { id: "x", label: "X", color: "#f1f5f9", icon: <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" /> },
  { id: "substack", label: "Substack", color: "#fb923c", icon: <path d="M21 4H3v2h18V4zm0 5H3v2h18V9zm0 5H3v8l9-5 9 5v-8z" /> }
];

export default function PlatformStreamCanvas() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let width = container.clientWidth;
    let height = container.clientHeight;
    
    setDimensions({ width, height });
    canvas.width = width;
    canvas.height = height;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        width = entry.contentRect.width;
        height = entry.contentRect.height;
        canvas.width = width;
        canvas.height = height;
        setDimensions({ width, height });
      }
    });
    resizeObserver.observe(container);

    const pathCount = SOURCES.length;
    const particles: NodeParticle[] = Array.from({ length: 24 }, () => ({
      pathIndex: Math.floor(Math.random() * pathCount),
      progress: Math.random(),
      speed: 0.002 + Math.random() * 0.003,
      size: 1.5 + Math.random() * 1.5,
      alpha: 0.4 + Math.random() * 0.6,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      const startX = 60;
      const endX = width - 80; // Stop before the AI icons
      const convergenceX = width * 0.55;
      const convergenceY = height * 0.5;

      const glowGrad = ctx.createRadialGradient(
        convergenceX, convergenceY, 5,
        convergenceX, convergenceY, width * 0.3
      );
      glowGrad.addColorStop(0, "rgba(56, 189, 248, 0.15)");
      glowGrad.addColorStop(0.6, "rgba(99, 102, 241, 0.05)");
      glowGrad.addColorStop(1, "rgba(10, 10, 10, 0)");
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, width, height);

      const paths = SOURCES.map((_, i) => {
        const spacing = height * 0.18;
        const offset = (height - (spacing * (pathCount - 1))) / 2;
        const startY = offset + (i * spacing);
        const cp1x = width * 0.25;
        const cp1y = startY;
        const cp2x = width * 0.4;
        const cp2y = convergenceY;
        return { startY, cp1x, cp1y, cp2x, cp2y };
      });

      const getBezierPoint = (p: (typeof paths)[0], t: number) => {
        if (t <= 0.6) {
          const localT = t / 0.6;
          const u = 1 - localT;
          const tt = localT * localT;
          const uu = u * u;
          const uuu = uu * u;
          const ttt = tt * localT;

          const x = uuu * startX + 3 * uu * localT * p.cp1x + 3 * u * tt * p.cp2x + ttt * convergenceX;
          const y = uuu * p.startY + 3 * uu * localT * p.cp1y + 3 * u * tt * p.cp2y + ttt * convergenceY;
          return { x, y };
        } else {
          const localT = (t - 0.6) / 0.4;
          const x = convergenceX + localT * (endX - convergenceX);
          const y = convergenceY;
          return { x, y };
        }
      };

      paths.forEach((p, idx) => {
        ctx.beginPath();
        ctx.moveTo(startX, p.startY);
        ctx.bezierCurveTo(p.cp1x, p.cp1y, p.cp2x, p.cp2y, convergenceX, convergenceY);
        ctx.lineTo(endX, convergenceY);

        const strokeGrad = ctx.createLinearGradient(startX, p.startY, endX, convergenceY);
        strokeGrad.addColorStop(0, SOURCES[idx].color + "40");
        strokeGrad.addColorStop(0.6, "rgba(56, 189, 248, 0.4)");
        strokeGrad.addColorStop(1, "rgba(168, 85, 247, 0.2)");

        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      ctx.beginPath();
      ctx.arc(convergenceX, convergenceY, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#38bdf8";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;

      particles.forEach((pt) => {
        pt.progress += pt.speed;
        if (pt.progress > 1) {
          pt.progress = 0;
          pt.pathIndex = Math.floor(Math.random() * pathCount);
        }

        const path = paths[pt.pathIndex];
        const pos = getBezierPoint(path, pt.progress);

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, pt.size, 0, Math.PI * 2);
        
        const sourceColor = SOURCES[pt.pathIndex].color;
        const unifiedColor = "#38bdf8";
        const glowColor = pt.progress > 0.6 ? "#a855f7" : (pt.progress < 0.3 ? sourceColor : unifiedColor);
        
        ctx.fillStyle = glowColor;
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 6;
        ctx.globalAlpha = pt.alpha * 0.9;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render();
    return () => {
      resizeObserver.disconnect();
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <div ref={containerRef} style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100vh", zIndex: -1, pointerEvents: "none" }}>
      <canvas
        ref={canvasRef}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
      
      {/* Input Sources Overlay */}
      {dimensions.height > 0 && SOURCES.map((src, i) => {
        const spacing = dimensions.height * 0.18;
        const offset = (dimensions.height - (spacing * (SOURCES.length - 1))) / 2;
        const top = offset + (i * spacing);
        
        return (
          <div 
            key={src.id}
            style={{
              position: "absolute",
              left: 24,
              top,
              transform: "translateY(-50%)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "var(--text-2)",
              fontSize: 11,
              fontWeight: 500,
            }}
          >
            <div style={{
              width: 24, height: 24, 
              borderRadius: 6, 
              background: "rgba(255,255,255,0.05)", 
              border: "1px solid var(--border)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: src.color
            }}>
              <svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                {src.icon}
              </svg>
            </div>
          </div>
        );
      })}

      {/* Output Chatbots Overlay */}
      {dimensions.height > 0 && (
        <div style={{
          position: "absolute",
          right: 24,
          top: "50%",
          transform: "translateY(-50%)",
          display: "flex",
          flexDirection: "column",
          gap: 12
        }}>
          {/* Claude Icon */}
          <div style={{
            display: "flex", alignItems: "center", gap: 8,
            color: "var(--text-1)", fontSize: 11, fontWeight: 500
          }}>
            <div style={{
              width: 28, height: 28, borderRadius: 8, 
              background: "rgba(217, 119, 87, 0.15)",
              border: "1px solid rgba(217, 119, 87, 0.3)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#d97757"
            }}>
              <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                <path d="M3.3 7l8.7 5 8.7-5"></path>
                <path d="M12 22V12"></path>
              </svg>
            </div>
          </div>
          
          {/* OpenAI Icon */}
          <div style={{
            display: "flex", alignItems: "center", gap: 8,
            color: "var(--text-1)", fontSize: 11, fontWeight: 500
          }}>
            <div style={{
              width: 28, height: 28, borderRadius: 8, 
              background: "rgba(16, 163, 127, 0.15)",
              border: "1px solid rgba(16, 163, 127, 0.3)",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "#10a37f"
            }}>
              <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2v20"></path>
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
              </svg>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
