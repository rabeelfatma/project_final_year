import React, { useState } from "react";

export default function FeaturesSection() {
  const [activeIndex, setActiveIndex] = useState(null);

  const features = [
    {
      title: "Role-Based Authentication",
      desc: "Secure login with dedicated dashboards for Students, Teachers, and Admins.",
    },
    {
      title: "Assignment Management",
      desc: "Teachers create assignments; students submit programming or text-based work securely.",
    },
    {
      title: "AI-Powered Evaluation",
      desc: "Gemini AI analyzes code logic, structure, and text quality for accurate results.",
    },
    {
      title: "Structural Plagiarism Detection",
      desc: "Compares same-assignment submissions and scores peer similarity for teacher review.",
    },
    {
      title: "AI Detection",
      desc: "Identifies AI-generated content so teachers can review authenticity with evaluations.",
    },
    {
      title: "Automated Grading & Feedback",
      desc: "Assigns marks from AI evaluation with feedback for students and teachers.",
    },
    {
      title: "Detailed Evaluation Reports",
      desc: "Generate and download in-depth evaluation reports for any assignment.",
    },
    {
      title: "Performance Analytics & Trends",
      desc: "Teacher dashboards show class and student performance with graphs and trends.",
    },
    {
      title: "Secure MongoDB Data Management",
      desc: "Users, assignments, submissions, evaluations, and reports stored securely.",
    },
  ];

  return (
    <div className="bg-transparent text-[var(--text-primary)]">
      <div className="py-14 md:py-16 px-6 md:px-8">
        <h2 className="qc-features-heading text-2xl md:text-3xl text-center font-semibold mb-8 md:mb-10 animate-fadeInUp">
          Key Features of <span>QuickCheck Hub</span>
        </h2>

        <div className="qc-features-grid">
          {features.map((feature, index) => (
            <div
              key={feature.title}
              onClick={() => setActiveIndex(index)}
              style={{ animationDelay: `${index * 80}ms` }}
              className={`qc-feature-card qc-features-card rounded-xl cursor-pointer animate-fadeInUp ${
                activeIndex === index ? "is-active" : ""
              }`}
            >
              <h3 title={feature.title}>{feature.title}</h3>
              <p
                className={`transition-colors duration-300 text-left ${
                  activeIndex === index
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--muted)]"
                }`}
              >
                {feature.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
