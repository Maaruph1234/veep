import { Header, Footer } from '@/components/Chrome'
export const metadata = { title: 'Privacy notice' }
const H = ({ children }: { children: React.ReactNode }) => <h2 className="pt-3 text-base font-bold text-navy">{children}</h2>
export default function Privacy() {
  return (
    <div>
      <Header />
      <main className="mx-auto max-w-2xl space-y-3 px-4 py-8 text-sm leading-6 text-slate-700">
        <h1 className="text-2xl font-extrabold text-navy">Privacy notice</h1>
        <p className="text-slate-500">APC Voter Engagement &amp; Vote Protection Project (VEEP 2027). Applies to Kebbi State.</p>

        <H>Who is responsible for your data</H>
        <p>The Directorate for Election Planning &amp; Monitoring (EPM), Kebbi State, decides why and how your data is used. This makes the Directorate the data controller under the Nigeria Data Protection Act 2023. Questions, requests and complaints go to the Directorate&apos;s office in Kebbi State, which handles data protection for this project.</p>

        <H>What we collect</H>
        <ul className="list-disc space-y-1 pl-5">
          <li>Full name</li>
          <li>Permanent Voter Card (PVC) number, where you choose to give it</li>
          <li>Local Government Area, ward, polling unit and its delimitation code</li>
          <li>Gender and disability status (you may choose &quot;Prefer not to say&quot;)</li>
          <li>Date of birth (we only record adults aged 18 or over)</li>
          <li>A record that you agreed to this notice, and when and by whom your record was entered</li>
        </ul>
        <p>We do not collect your phone number, address, photograph, how you voted, or how you intend to vote.</p>

        <H>Why we collect it</H>
        <p>To plan voter engagement and vote protection for the 2027 elections. This means knowing how many supporters are registered at each polling unit, ward and LGA, so that agents and resources can be placed where they are needed. We do not use your data for advertising, we do not sell it, and we do not try to work out your voting choices.</p>

        <H>Our legal basis</H>
        <p>Your consent. Information that shows political support can be treated as sensitive personal data, so we only record it when you have freely agreed after seeing this notice. Agreeing is voluntary and you lose nothing by saying no.</p>

        <H>How your record is entered</H>
        <p>Sponsors do not type their own data. A small team of EPM operators enters records on behalf of each sponsor. Each operator has a personal login, can only open the sponsors assigned to them, and is bound by a written confidentiality agreement.</p>

        <H>Who can see your data</H>
        <ul className="list-disc space-y-1 pl-5">
          <li>The operator who enters your record, and the operators assigned to the same sponsor</li>
          <li>EPM administrators, who can see all records</li>
          <li>Our technology providers, who host and secure the system on our instructions and may not use your data for their own purposes</li>
        </ul>
        <p>We do not share your data with anyone else unless the law requires it. Every sign-in, view, change and export is logged. Records are not shown on any public page.</p>

        <H>How we protect it</H>
        <p>Data is stored in an access-controlled database, sent over encrypted connections, and separated so that each operator sees only their assigned sponsors. Staff accounts are individual and can be switched off at once. Administrators can review the activity log for misuse.</p>

        <H>Where it is stored</H>
        <p>Our hosting and database providers run secure data centres that may be outside Nigeria. We use only providers that protect data to a standard comparable to Nigerian law, and we do not send your data to anyone for their own use.</p>

        <H>How long we keep it</H>
        <p>Until the 2027 election cycle has finished, including any petitions. We then delete or fully anonymise records within 12 months after the last election in the cycle is concluded. Records you ask us to delete are removed sooner, as described below.</p>

        <H>Your rights</H>
        <p>You can ask us at any time to:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>tell you what data we hold about you and give you a copy</li>
          <li>correct anything that is wrong</li>
          <li>delete your record</li>
          <li>stop using your data, or withdraw your consent</li>
        </ul>
        <p>Withdrawing consent does not affect what we did before you withdrew. We will reply within 30 days. To make a request, contact the Directorate&apos;s office in Kebbi State and give your name, ward and polling unit so we can find your record. We may ask you to prove who you are before we act.</p>

        <H>Complaints</H>
        <p>If you think we have handled your data wrongly, tell us first and we will try to put it right. You can also complain to the Nigeria Data Protection Commission (NDPC).</p>

        <H>Changes to this notice</H>
        <p>If we change how we use your data, we will update this page. We will not use your data for a new purpose without asking you again where the law requires it.</p>
      </main>
      <Footer />
    </div>
  )
}
