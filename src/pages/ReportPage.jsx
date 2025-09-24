import AnnouncementBar from '@/components/AnnouncementBar'
import LogoWithTagline from '@/components/LogoWithTagline'
import React from 'react'
import ReportsPage from '@/components/Reports'
import NavBar from '@/components/Navbar'
import Footer from '@/components/Footer'

const ReportPage = () => {
  return (
    <div>
        <AnnouncementBar/>
        <LogoWithTagline/>
        <NavBar/>
        <ReportsPage/>
       <Footer/>
    </div>
  )
}

export default ReportPage