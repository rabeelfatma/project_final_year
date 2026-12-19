import React from "react";
import { VEHARI_DEPARTMENTS } from "../../utils/registrationCatalog";

/** Named CS faculty — exact spellings from product owner. */
const COMPUTER_SCIENCE_FACULTY = [
  "Komal Hassan",
  "Manzoor Ahmad",
  "Umar Raheed",
  "Farhad Mubashir",
  "M. Abdullah",
  "Waseem Musasir",
  "M. Mudassir",
  "Rashid Jahangir",
  "Waseem Akram",
];

const CS_DEPT_DISPLAY = "Computer Science Department";
const CS_SIGNUP_DEPARTMENT = "Department of Computer Science";

/** Remaining signup departments (exact catalog labels) without verified named faculty. */
const OTHER_SIGNUP_DEPARTMENTS = VEHARI_DEPARTMENTS.filter(
  (dept) => dept !== CS_SIGNUP_DEPARTMENT
);

export default function AboutSection() {
  return (
    <div className="bg-transparent text-[var(--text-primary)]">
      <div className="py-20 px-8 text-center">
        <h2 className="text-4xl text-[var(--accent)] mb-12 font-bold animate-fadeInUp">
          About QuickCheck Hub
        </h2>

        <p
          className="text-[var(--muted)] max-w-3xl mx-auto mb-12 text-lg md:text-xl animate-fadeInUp text-justify leading-relaxed"
          style={{ animationDelay: "100ms" }}
        >
          QuickCheck Hub is an AI-powered platform for automated assignment evaluation,
          helping instructors assess programming and text-based work with greater speed and consistency.
          Powered by Gemini AI, it delivers structured feedback while supporting plagiarism detection
          to surface peer similarity across submissions on the same assignment.
          Built-in AI Detection further strengthens academic integrity by identifying AI-generated content
          in student work, giving teachers clearer insight before results are published.
        </p>

        {/* CORE ADMIN */}
        <div className="mb-16">
          <h3
            className="text-2xl text-[var(--accent)] mb-6 font-semibold animate-fadeInUp"
            style={{ animationDelay: "150ms" }}
          >
            Core Admins
          </h3>

          <div className="flex justify-center">
            <div
              className="qc-feature-card qc-feature-card--static qc-about-admin-card animate-fadeInUp"
              style={{ animationDelay: "200ms" }}
            >
              <h4 className="font-bold text-[var(--text-primary)]">
                Rabeel Ramzan
              </h4>
              <p className="text-[var(--muted)] text-xs sm:text-sm">
                System Administrator
              </p>
              <p className="text-[var(--muted)] text-xs sm:text-sm">
                rabeelramzan50@gmail.com
              </p>
            </div>
          </div>
        </div>

        {/* FACULTY — CS named teachers + department cards for other signup depts */}
        <div className="mb-16">
          <h3
            className="text-2xl text-[var(--accent)] mb-6 font-semibold animate-fadeInUp text-center"
            style={{ animationDelay: "350ms" }}
          >
            Faculty Members
          </h3>

          <div className="qc-about-faculty-grid">
            {COMPUTER_SCIENCE_FACULTY.map((name, index) => (
              <div
                key={name}
                className="qc-feature-card qc-feature-card--static qc-about-faculty-card animate-fadeInUp"
                style={{ animationDelay: `${400 + index * 40}ms` }}
              >
                <h4 className="font-bold text-[var(--text-primary)]">
                  {name}
                </h4>
                <p className="text-[var(--muted)] text-xs sm:text-sm">
                  {CS_DEPT_DISPLAY}
                </p>
              </div>
            ))}

            {OTHER_SIGNUP_DEPARTMENTS.map((department, index) => (
              <div
                key={department}
                className="qc-feature-card qc-feature-card--static qc-about-faculty-card animate-fadeInUp"
                style={{
                  animationDelay: `${400 + (COMPUTER_SCIENCE_FACULTY.length + index) * 40}ms`,
                }}
              >
                <h4 className="font-bold text-[var(--text-primary)]">
                  Faculty Members
                </h4>
                <p className="text-[var(--muted)] text-xs sm:text-sm">
                  {department}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* STUDENT ACHIEVEMENTS */}
        <div className="mb-16">
          <h3
            className="text-2xl text-[var(--accent)] mb-6 font-semibold animate-fadeInUp"
            style={{ animationDelay: "650ms" }}
          >
            Student Achievements
          </h3>

          <p
            className="text-[var(--muted)] max-w-3xl mx-auto text-lg md:text-xl animate-fadeInUp text-justify"
            style={{ animationDelay: "700ms" }}
          >
            Our students consistently excel in the Computer Science program, achieving top marks
            and participating in national and international competitions. High-performing students
            are recognized through awards, scholarships, and academic honors each year.
          </p>
        </div>
      </div>
    </div>
  );
}
