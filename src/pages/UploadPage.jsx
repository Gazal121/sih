import AnnouncementBar from '@/components/AnnouncementBar'
import LogoWithTagline from '@/components/LogoWithTagline'
import NavBar from '@/components/Navbar'
import UploadOCRCompliance from '@/components/UploadImage'
import UploadImage from '@/components/UploadImage'

import React from 'react'

const UploadPage = () => {
  return (
    <div>
        <AnnouncementBar/>
        <LogoWithTagline/>
        <NavBar/>
      <UploadOCRCompliance/>
    </div>
  )
}

export default UploadPage