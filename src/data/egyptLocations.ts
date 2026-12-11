export interface DistrictEntry {
  value: string
  nameAr: string
  nameEn: string
}

export interface GovernorateEntry {
  value: string
  nameAr: string
  nameEn: string
  districts: readonly DistrictEntry[]
}

export const egyptGovernorates: readonly GovernorateEntry[] = [
  {
    value: 'Cairo',
    nameAr: 'القاهرة',
    nameEn: 'Cairo',
    districts: [
      { value: '5th Settlement', nameAr: 'التجمع الخامس - القاهرة الجديدة', nameEn: '5th Settlement - New Cairo' },
      { value: '1st Settlement', nameAr: 'التجمع الأول - القاهرة الجديدة', nameEn: '1st Settlement - New Cairo' },
      { value: '3rd Settlement', nameAr: 'التجمع الثالث - القاهرة الجديدة', nameEn: '3rd Settlement - New Cairo' },
      { value: 'Al Rehab', nameAr: 'الرحاب', nameEn: 'Al Rehab' },
      { value: 'Madinaty', nameAr: 'مدينتي', nameEn: 'Madinaty' },
      { value: 'New Administrative Capital', nameAr: 'العاصمة الإدارية الجديدة', nameEn: 'New Administrative Capital' },
      { value: 'El Shorouk', nameAr: 'الشروق', nameEn: 'El Shorouk' },
      { value: 'Badr City', nameAr: 'مدينة بدر', nameEn: 'Badr City' },
      { value: 'Capital Gardens', nameAr: 'حدائق العاصمة', nameEn: 'Capital Gardens' },
      { value: 'Nasr City', nameAr: 'مدينة نصر', nameEn: 'Nasr City' },
      { value: 'Heliopolis', nameAr: 'مصر الجديدة', nameEn: 'Heliopolis' },
      { value: 'Nozha', nameAr: 'النزهة', nameEn: 'Nozha' },
      { value: 'Sheraton', nameAr: 'مساكن شيراتون', nameEn: 'Sheraton' },
      { value: 'Maadi', nameAr: 'المعادي', nameEn: 'Maadi' },
      { value: 'Zahraa El Maadi', nameAr: 'زهراء المعادي', nameEn: 'Zahraa El Maadi' },
      { value: 'Mokattam', nameAr: 'المقطم', nameEn: 'Mokattam' },
      { value: 'Zamalek', nameAr: 'الزمالك', nameEn: 'Zamalek' },
      { value: 'Garden City', nameAr: 'جاردن سيتي', nameEn: 'Garden City' },
      { value: 'Downtown Cairo', nameAr: 'وسط البلد', nameEn: 'Downtown Cairo' },
      { value: 'Abdeen', nameAr: 'عابدين', nameEn: 'Abdeen' },
      { value: 'Shubra', nameAr: 'شبرا', nameEn: 'Shubra' },
      { value: 'Abbassia', nameAr: 'العباسية', nameEn: 'Abbassia' },
      { value: 'Hadayek El Kobba', nameAr: 'حدائق القبة', nameEn: 'Hadayek El Kobba' },
      { value: 'Zaytoun', nameAr: 'الزيتون', nameEn: 'Zaytoun' },
      { value: 'Ain Shams', nameAr: 'عين شمس', nameEn: 'Ain Shams' },
      { value: 'El Marg', nameAr: 'المرج', nameEn: 'El Marg' },
      { value: 'El Salam', nameAr: 'مدينة السلام', nameEn: 'El Salam' },
      { value: 'El Obour', nameAr: 'العبور', nameEn: 'El Obour' },
      { value: 'Helwan', nameAr: 'حلوان', nameEn: 'Helwan' },
      { value: '15th of May', nameAr: '15 مايو', nameEn: '15th of May' },
      { value: 'El Sayeda Zeinab', nameAr: 'السيدة زينب', nameEn: 'El Sayeda Zeinab' },
      { value: 'Old Cairo', nameAr: 'مصر القديمة', nameEn: 'Old Cairo' },
      { value: 'El Basatin', nameAr: 'البساتين', nameEn: 'El Basatin' },
      { value: 'Dar El Salam', nameAr: 'دار السلام', nameEn: 'Dar El Salam' },
      { value: 'El Matareya', nameAr: 'المطرية', nameEn: 'El Matareya' },
    ],
  },
  {
    value: 'Giza',
    nameAr: 'الجيزة',
    nameEn: 'Giza',
    districts: [
      { value: '6th of October', nameAr: 'السادس من أكتوبر', nameEn: '6th of October' },
      { value: 'Sheikh Zayed', nameAr: 'الشيخ زايد', nameEn: 'Sheikh Zayed' },
      { value: 'Hadayek October', nameAr: 'حدائق أكتوبر', nameEn: 'Hadayek October' },
      { value: 'New October', nameAr: 'أكتوبر الجديدة', nameEn: 'New October' },
      { value: 'Hadayek El Ahram', nameAr: 'حدائق الأهرام', nameEn: 'Hadayek El Ahram' },
      { value: 'Dokki', nameAr: 'الدقي', nameEn: 'Dokki' },
      { value: 'Mohandessin', nameAr: 'المهندسين', nameEn: 'Mohandessin' },
      { value: 'Agouza', nameAr: 'العجوزة', nameEn: 'Agouza' },
      { value: 'Haram', nameAr: 'الهرم', nameEn: 'Haram' },
      { value: 'Faisal', nameAr: 'فيصل', nameEn: 'Faisal' },
      { value: 'Imbaba', nameAr: 'إمبابة', nameEn: 'Imbaba' },
      { value: 'Warraq', nameAr: 'الوراق', nameEn: 'Warraq' },
      { value: 'Boulaq El Dakrour', nameAr: 'بولاق الدكرور', nameEn: 'Boulaq El Dakrour' },
      { value: 'Omraneya', nameAr: 'العمرانية', nameEn: 'Omraneya' },
      { value: 'Giza District', nameAr: 'حي الجيزة', nameEn: 'Giza District' },
      { value: 'Badrashein', nameAr: 'البدرشين', nameEn: 'Badrashein' },
      { value: 'Hawamdeya', nameAr: 'الحوامدية', nameEn: 'Hawamdeya' },
      { value: 'Kerdasa', nameAr: 'كرداسة', nameEn: 'Kerdasa' },
      { value: 'Abu Rawash', nameAr: 'أبو رواش', nameEn: 'Abu Rawash' },
    ],
  },
  {
    value: 'Alexandria',
    nameAr: 'الإسكندرية',
    nameEn: 'Alexandria',
    districts: [
      { value: 'Smouha', nameAr: 'سموحة', nameEn: 'Smouha' },
      { value: 'Sidi Gaber', nameAr: 'سيدي جابر', nameEn: 'Sidi Gaber' },
      { value: 'Sidi Bishr', nameAr: 'سيدي بشر', nameEn: 'Sidi Bishr' },
      { value: 'Montaza', nameAr: 'المنتزه', nameEn: 'Montaza' },
      { value: 'Miami', nameAr: 'ميامي', nameEn: 'Miami' },
      { value: 'San Stefano', nameAr: 'سان ستيفانو', nameEn: 'San Stefano' },
      { value: 'Stanley', nameAr: 'ستانلي', nameEn: 'Stanley' },
      { value: 'Roushdy', nameAr: 'رشدي', nameEn: 'Roushdy' },
      { value: 'Kafr Abdo', nameAr: 'كفر عبده', nameEn: 'Kafr Abdo' },
      { value: 'Glim', nameAr: 'جليم', nameEn: 'Glim' },
      { value: 'Louran', nameAr: 'لوران', nameEn: 'Louran' },
      { value: 'Mandara', nameAr: 'المندرة', nameEn: 'Mandara' },
      { value: 'Maamoura', nameAr: 'المعمورة', nameEn: 'Maamoura' },
      { value: 'Borg El Arab', nameAr: 'برج العرب', nameEn: 'Borg El Arab' },
      { value: 'New Borg El Arab', nameAr: 'برج العرب الجديدة', nameEn: 'New Borg El Arab' },
      { value: 'Agami', nameAr: 'العجمي', nameEn: 'Agami' },
      { value: 'Amreya', nameAr: 'العامرية', nameEn: 'Amreya' },
      { value: 'Moharam Bek', nameAr: 'محرم بك', nameEn: 'Moharam Bek' },
    ],
  },
  {
    value: 'Qalyubia',
    nameAr: 'القليوبية',
    nameEn: 'Qalyubia',
    districts: [
      { value: 'Banha', nameAr: 'بنها', nameEn: 'Banha' },
      { value: 'Shubra El Kheima', nameAr: 'شبرا الخيمة', nameEn: 'Shubra El Kheima' },
      { value: 'El Obour City', nameAr: 'مدينة العبور', nameEn: 'El Obour City' },
      { value: 'Qalyub', nameAr: 'قليوب', nameEn: 'Qalyub' },
      { value: 'El Khanka', nameAr: 'الخانكة', nameEn: 'El Khanka' },
      { value: 'Qaha', nameAr: 'قها', nameEn: 'Qaha' },
      { value: 'Toukh', nameAr: 'طوخ', nameEn: 'Toukh' },
      { value: 'El Qanater El Khayreya', nameAr: 'القناطر الخيرية', nameEn: 'El Qanater El Khayreya' },
      { value: 'Shibin El Qanater', nameAr: 'شبين القناطر', nameEn: 'Shibin El Qanater' },
      { value: 'Kafr Shukr', nameAr: 'كفر شكر', nameEn: 'Kafr Shukr' },
    ],
  },
  {
    value: 'Dakahlia',
    nameAr: 'الدقهلية',
    nameEn: 'Dakahlia',
    districts: [
      { value: 'Mansoura', nameAr: 'المنصورة', nameEn: 'Mansoura' },
      { value: 'New Mansoura', nameAr: 'المنصورة الجديدة', nameEn: 'New Mansoura' },
      { value: 'Talkha', nameAr: 'طلخا', nameEn: 'Talkha' },
      { value: 'Mit Ghamr', nameAr: 'ميت غمر', nameEn: 'Mit Ghamr' },
      { value: 'Sinbillawain', nameAr: 'السنبلاوين', nameEn: 'Sinbillawain' },
      { value: 'Belqas', nameAr: 'بلقاس', nameEn: 'Belqas' },
      { value: 'Gamasa', nameAr: 'جمصة', nameEn: 'Gamasa' },
      { value: 'Sherbin', nameAr: 'شربين', nameEn: 'Sherbin' },
      { value: 'Dekernes', nameAr: 'دكرنس', nameEn: 'Dekernes' },
      { value: 'Aga', nameAr: 'أجا', nameEn: 'Aga' },
      { value: 'Manzala', nameAr: 'المنزلة', nameEn: 'Manzala' },
    ],
  },
  {
    value: 'Sharqia',
    nameAr: 'الشرقية',
    nameEn: 'Sharqia',
    districts: [
      { value: 'Zagazig', nameAr: 'الزقازيق', nameEn: 'Zagazig' },
      { value: '10th of Ramadan', nameAr: 'العاشر من رمضان', nameEn: '10th of Ramadan' },
      { value: 'Bilbeis', nameAr: 'بلبيس', nameEn: 'Bilbeis' },
      { value: 'Minya El Qamh', nameAr: 'منيا القمح', nameEn: 'Minya El Qamh' },
      { value: 'Faqous', nameAr: 'فاقوس', nameEn: 'Faqous' },
      { value: 'Abu Hammad', nameAr: 'أبو حماد', nameEn: 'Abu Hammad' },
      { value: 'Abu Kabir', nameAr: 'أبو كبير', nameEn: 'Abu Kabir' },
      { value: 'Hihya', nameAr: 'ههيا', nameEn: 'Hihya' },
      { value: 'El Salheya El Gedida', nameAr: 'الصالحية الجديدة', nameEn: 'New Salheya' },
    ],
  },
  {
    value: 'Gharbia',
    nameAr: 'الغربية',
    nameEn: 'Gharbia',
    districts: [
      { value: 'Tanta', nameAr: 'طنطا', nameEn: 'Tanta' },
      { value: 'El Mahalla El Kubra', nameAr: 'المحلة الكبرى', nameEn: 'El Mahalla El Kubra' },
      { value: 'Kafr El Zayat', nameAr: 'كفر الزيات', nameEn: 'Kafr El Zayat' },
      { value: 'Zefta', nameAr: 'زفتى', nameEn: 'Zefta' },
      { value: 'El Santa', nameAr: 'السنطة', nameEn: 'El Santa' },
      { value: 'Samanoud', nameAr: 'سمنود', nameEn: 'Samanoud' },
      { value: 'Basyoun', nameAr: 'بسيون', nameEn: 'Basyoun' },
      { value: 'Qutour', nameAr: 'قطور', nameEn: 'Qutour' },
    ],
  },
  {
    value: 'Monufia',
    nameAr: 'المنوفية',
    nameEn: 'Monufia',
    districts: [
      { value: 'Shibin El Kom', nameAr: 'شبين الكوم', nameEn: 'Shibin El Kom' },
      { value: 'Sadat City', nameAr: 'مدينة السادات', nameEn: 'Sadat City' },
      { value: 'Menouf', nameAr: 'منوف', nameEn: 'Menouf' },
      { value: 'Ashmoun', nameAr: 'أشمون', nameEn: 'Ashmoun' },
      { value: 'Quesna', nameAr: 'قويسنا', nameEn: 'Quesna' },
      { value: 'El Bagour', nameAr: 'الباجور', nameEn: 'El Bagour' },
      { value: 'Tala', nameAr: 'تلا', nameEn: 'Tala' },
      { value: 'Berket El Sabaa', nameAr: 'بركة السبع', nameEn: 'Berket El Sabaa' },
    ],
  },
  {
    value: 'Beheira',
    nameAr: 'البحيرة',
    nameEn: 'Beheira',
    districts: [
      { value: 'Damanhour', nameAr: 'دمنهور', nameEn: 'Damanhour' },
      { value: 'Kafr El Dawwar', nameAr: 'كفر الدوار', nameEn: 'Kafr El Dawwar' },
      { value: 'Rashid', nameAr: 'رشيد', nameEn: 'Rashid' },
      { value: 'Edko', nameAr: 'إدكو', nameEn: 'Edko' },
      { value: 'Abu Hummus', nameAr: 'أبو حمص', nameEn: 'Abu Hummus' },
      { value: 'Kom Hamada', nameAr: 'كوم حمادة', nameEn: 'Kom Hamada' },
      { value: 'Etay El Baroud', nameAr: 'إيتاي البارود', nameEn: 'Etay El Baroud' },
      { value: 'Wadi El Natrun', nameAr: 'وادي النطرون', nameEn: 'Wadi El Natrun' },
      { value: 'New Nubariya', nameAr: 'النوبارية الجديدة', nameEn: 'New Nubariya' },
    ],
  },
  {
    value: 'Kafr El Sheikh',
    nameAr: 'كفر الشيخ',
    nameEn: 'Kafr El Sheikh',
    districts: [
      { value: 'Kafr El Sheikh City', nameAr: 'مدينة كفر الشيخ', nameEn: 'Kafr El Sheikh City' },
      { value: 'Desouk', nameAr: 'دسوق', nameEn: 'Desouk' },
      { value: 'Baltim', nameAr: 'بلطيم', nameEn: 'Baltim' },
      { value: 'El Hamoul', nameAr: 'الحامول', nameEn: 'El Hamoul' },
      { value: 'Biyala', nameAr: 'بيلا', nameEn: 'Biyala' },
      { value: 'Sidi Salem', nameAr: 'سيدي سالم', nameEn: 'Sidi Salem' },
      { value: 'Fuwa', nameAr: 'فوه', nameEn: 'Fuwa' },
      { value: 'Motobas', nameAr: 'مطوبس', nameEn: 'Motobas' },
    ],
  },
  {
    value: 'Damietta',
    nameAr: 'دمياط',
    nameEn: 'Damietta',
    districts: [
      { value: 'Damietta City', nameAr: 'دمياط', nameEn: 'Damietta City' },
      { value: 'New Damietta', nameAr: 'دمياط الجديدة', nameEn: 'New Damietta' },
      { value: 'Ras El Bar', nameAr: 'رأس البر', nameEn: 'Ras El Bar' },
      { value: 'Faraskour', nameAr: 'فارسكور', nameEn: 'Faraskour' },
      { value: 'El Zarqa', nameAr: 'الزرقا', nameEn: 'El Zarqa' },
      { value: 'Kafr Saad', nameAr: 'كفر سعد', nameEn: 'Kafr Saad' },
    ],
  },
  {
    value: 'Port Said',
    nameAr: 'بورسعيد',
    nameEn: 'Port Said',
    districts: [
      { value: 'Al Sharq', nameAr: 'حي الشرق', nameEn: 'Al Sharq' },
      { value: 'Port Fouad', nameAr: 'بورفؤاد', nameEn: 'Port Fouad' },
      { value: 'Al Arab', nameAr: 'حي العرب', nameEn: 'Al Arab' },
      { value: 'Al Manakh', nameAr: 'حي المناخ', nameEn: 'Al Manakh' },
      { value: 'Al Zohour', nameAr: 'حي الزهور', nameEn: 'Al Zohour' },
      { value: 'Al Dawahy', nameAr: 'حي الضواحي', nameEn: 'Al Dawahy' },
      { value: 'East Port Said', nameAr: 'شرق بورسعيد', nameEn: 'East Port Said' },
    ],
  },
  {
    value: 'Ismailia',
    nameAr: 'الإسماعيلية',
    nameEn: 'Ismailia',
    districts: [
      { value: 'Ismailia City', nameAr: 'مدينة الإسماعيلية', nameEn: 'Ismailia City' },
      { value: 'New Ismailia', nameAr: 'الإسماعيلية الجديدة', nameEn: 'New Ismailia' },
      { value: 'Fayed', nameAr: 'فايد', nameEn: 'Fayed' },
      { value: 'El Qantara East', nameAr: 'القنطرة شرق', nameEn: 'El Qantara East' },
      { value: 'El Qantara West', nameAr: 'القنطرة غرب', nameEn: 'El Qantara West' },
      { value: 'El Tal El Kebir', nameAr: 'التل الكبير', nameEn: 'El Tal El Kebir' },
      { value: 'Abu Suweir', nameAr: 'أبو صوير', nameEn: 'Abu Suweir' },
    ],
  },
  {
    value: 'Suez',
    nameAr: 'السويس',
    nameEn: 'Suez',
    districts: [
      { value: 'Suez District', nameAr: 'حي السويس', nameEn: 'Suez District' },
      { value: 'Arbaeen', nameAr: 'الأربعين', nameEn: 'Arbaeen' },
      { value: 'Faisal Suez', nameAr: 'فيصل (السويس)', nameEn: 'Faisal (Suez)' },
      { value: 'Ataka', nameAr: 'عتاقة', nameEn: 'Ataka' },
      { value: 'El Ganayen', nameAr: 'الجناين', nameEn: 'El Ganayen' },
      { value: 'Ain Sokhna', nameAr: 'العين السخنة', nameEn: 'Ain Sokhna' },
    ],
  },
  {
    value: 'North Sinai',
    nameAr: 'شمال سيناء',
    nameEn: 'North Sinai',
    districts: [
      { value: 'Arish', nameAr: 'العريش', nameEn: 'Arish' },
      { value: 'Sheikh Zuweid', nameAr: 'الشيخ زويد', nameEn: 'Sheikh Zuweid' },
      { value: 'Rafah', nameAr: 'رفح', nameEn: 'Rafah' },
      { value: 'Bir El Abd', nameAr: 'بئر العبد', nameEn: 'Bir El Abd' },
      { value: 'El Hasana', nameAr: 'الحسنة', nameEn: 'El Hasana' },
      { value: 'Nakhl', nameAr: 'نخل', nameEn: 'Nakhl' },
    ],
  },
  {
    value: 'South Sinai',
    nameAr: 'جنوب سيناء',
    nameEn: 'South Sinai',
    districts: [
      { value: 'Sharm El Sheikh', nameAr: 'شرم الشيخ', nameEn: 'Sharm El Sheikh' },
      { value: 'Dahab', nameAr: 'دهب', nameEn: 'Dahab' },
      { value: 'El Tor', nameAr: 'الطور', nameEn: 'El Tor' },
      { value: 'Nuweiba', nameAr: 'نويبع', nameEn: 'Nuweiba' },
      { value: 'Taba', nameAr: 'طابا', nameEn: 'Taba' },
      { value: 'Ras Sidr', nameAr: 'رأس سدر', nameEn: 'Ras Sidr' },
      { value: 'Saint Catherine', nameAr: 'سانت كاترين', nameEn: 'Saint Catherine' },
    ],
  },
  {
    value: 'Fayoum',
    nameAr: 'الفيوم',
    nameEn: 'Fayoum',
    districts: [
      { value: 'Fayoum City', nameAr: 'مدينة الفيوم', nameEn: 'Fayoum City' },
      { value: 'New Fayoum', nameAr: 'الفيوم الجديدة', nameEn: 'New Fayoum' },
      { value: 'Sinnuris', nameAr: 'سنورس', nameEn: 'Sinnuris' },
      { value: 'Ibshaway', nameAr: 'إبشواي', nameEn: 'Ibshaway' },
      { value: 'Itsa', nameAr: 'إطسا', nameEn: 'Itsa' },
      { value: 'Tamiya', nameAr: 'طامية', nameEn: 'Tamiya' },
      { value: 'Yousef El Seddik', nameAr: 'يوسف الصديق', nameEn: 'Yousef El Seddik' },
    ],
  },
  {
    value: 'Beni Suef',
    nameAr: 'بني سويف',
    nameEn: 'Beni Suef',
    districts: [
      { value: 'Beni Suef City', nameAr: 'مدينة بني سويف', nameEn: 'Beni Suef City' },
      { value: 'New Beni Suef', nameAr: 'بني سويف الجديدة', nameEn: 'New Beni Suef' },
      { value: 'El Wasta', nameAr: 'الواسطى', nameEn: 'El Wasta' },
      { value: 'Nasser', nameAr: 'ناصر', nameEn: 'Nasser' },
      { value: 'Biba', nameAr: 'ببا', nameEn: 'Biba' },
      { value: 'El Fashn', nameAr: 'الفشن', nameEn: 'El Fashn' },
      { value: 'Ihnasia', nameAr: 'إهناسيا', nameEn: 'Ihnasia' },
    ],
  },
  {
    value: 'Minya',
    nameAr: 'المنيا',
    nameEn: 'Minya',
    districts: [
      { value: 'Minya City', nameAr: 'مدينة المنيا', nameEn: 'Minya City' },
      { value: 'New Minya', nameAr: 'المنيا الجديدة', nameEn: 'New Minya' },
      { value: 'Mallawi', nameAr: 'ملوي', nameEn: 'Mallawi' },
      { value: 'Samalut', nameAr: 'سمالوط', nameEn: 'Samalut' },
      { value: 'Maghagha', nameAr: 'مغاغة', nameEn: 'Maghagha' },
      { value: 'Bani Mazar', nameAr: 'بني مزار', nameEn: 'Bani Mazar' },
      { value: 'Abu Qurqas', nameAr: 'أبو قرقاص', nameEn: 'Abu Qurqas' },
    ],
  },
  {
    value: 'Assiut',
    nameAr: 'أسيوط',
    nameEn: 'Assiut',
    districts: [
      { value: 'Assiut City', nameAr: 'مدينة أسيوط', nameEn: 'Assiut City' },
      { value: 'New Assiut', nameAr: 'أسيوط الجديدة', nameEn: 'New Assiut' },
      { value: 'Dayrout', nameAr: 'ديروط', nameEn: 'Dayrout' },
      { value: 'El Quseyya', nameAr: 'القوصية', nameEn: 'El Quseyya' },
      { value: 'Manfalut', nameAr: 'منفلوط', nameEn: 'Manfalut' },
      { value: 'Abnoub', nameAr: 'أبنوب', nameEn: 'Abnoub' },
      { value: 'Abu Tig', nameAr: 'أبو تيج', nameEn: 'Abu Tig' },
    ],
  },
  {
    value: 'Sohag',
    nameAr: 'سوهاج',
    nameEn: 'Sohag',
    districts: [
      { value: 'Sohag City', nameAr: 'مدينة سوهاج', nameEn: 'Sohag City' },
      { value: 'New Sohag', nameAr: 'سوهاج الجديدة', nameEn: 'New Sohag' },
      { value: 'Akhmim', nameAr: 'أخميم', nameEn: 'Akhmim' },
      { value: 'Girga', nameAr: 'جرجا', nameEn: 'Girga' },
      { value: 'Tahta', nameAr: 'طهطا', nameEn: 'Tahta' },
      { value: 'Tima', nameAr: 'طما', nameEn: 'Tima' },
      { value: 'El Balyana', nameAr: 'البلينا', nameEn: 'El Balyana' },
    ],
  },
  {
    value: 'Qena',
    nameAr: 'قنا',
    nameEn: 'Qena',
    districts: [
      { value: 'Qena City', nameAr: 'مدينة قنا', nameEn: 'Qena City' },
      { value: 'New Qena', nameAr: 'قنا الجديدة', nameEn: 'New Qena' },
      { value: 'Nag Hammadi', nameAr: 'نجع حمادي', nameEn: 'Nag Hammadi' },
      { value: 'Qus', nameAr: 'قوص', nameEn: 'Qus' },
      { value: 'Dishna', nameAr: 'دشنا', nameEn: 'Dishna' },
      { value: 'Abu Tesht', nameAr: 'أبو تشت', nameEn: 'Abu Tesht' },
    ],
  },
  {
    value: 'Luxor',
    nameAr: 'الأقصر',
    nameEn: 'Luxor',
    districts: [
      { value: 'Luxor City', nameAr: 'مدينة الأقصر', nameEn: 'Luxor City' },
      { value: 'New Thebes', nameAr: 'طيبة الجديدة', nameEn: 'New Thebes' },
      { value: 'Esna', nameAr: 'إسنا', nameEn: 'Esna' },
      { value: 'Armant', nameAr: 'أرمنت', nameEn: 'Armant' },
      { value: 'El Tod', nameAr: 'الطود', nameEn: 'El Tod' },
      { value: 'El Qurna', nameAr: 'القرنة', nameEn: 'El Qurna' },
    ],
  },
  {
    value: 'Aswan',
    nameAr: 'أسوان',
    nameEn: 'Aswan',
    districts: [
      { value: 'Aswan City', nameAr: 'مدينة أسوان', nameEn: 'Aswan City' },
      { value: 'New Aswan', nameAr: 'أسوان الجديدة', nameEn: 'New Aswan' },
      { value: 'Kom Ombo', nameAr: 'كوم أمبو', nameEn: 'Kom Ombo' },
      { value: 'Edfu', nameAr: 'إدفو', nameEn: 'Edfu' },
      { value: 'Daraw', nameAr: 'دراو', nameEn: 'Daraw' },
      { value: 'Abu Simbel', nameAr: 'أبو سمبل', nameEn: 'Abu Simbel' },
    ],
  },
  {
    value: 'Red Sea',
    nameAr: 'البحر الأحمر',
    nameEn: 'Red Sea',
    districts: [
      { value: 'Hurghada', nameAr: 'الغردقة', nameEn: 'Hurghada' },
      { value: 'El Gouna', nameAr: 'الجونة', nameEn: 'El Gouna' },
      { value: 'Sahl Hasheesh', nameAr: 'سهل حشيش', nameEn: 'Sahl Hasheesh' },
      { value: 'Safaga', nameAr: 'سفاجا', nameEn: 'Safaga' },
      { value: 'Marsa Alam', nameAr: 'مرسى علم', nameEn: 'Marsa Alam' },
      { value: 'El Quseir', nameAr: 'القصير', nameEn: 'El Quseir' },
      { value: 'Ras Gharib', nameAr: 'رأس غارب', nameEn: 'Ras Gharib' },
    ],
  },
  {
    value: 'New Valley',
    nameAr: 'الوادي الجديد',
    nameEn: 'New Valley',
    districts: [
      { value: 'Kharga', nameAr: 'الخارجة', nameEn: 'Kharga' },
      { value: 'Dakhla', nameAr: 'الداخلة', nameEn: 'Dakhla' },
      { value: 'Farafra', nameAr: 'الفرافرة', nameEn: 'Farafra' },
      { value: 'Baris', nameAr: 'باريس', nameEn: 'Baris' },
      { value: 'Balat', nameAr: 'بلاط', nameEn: 'Balat' },
    ],
  },
  {
    value: 'Matrouh',
    nameAr: 'مطروح',
    nameEn: 'Matrouh',
    districts: [
      { value: 'Marsa Matrouh', nameAr: 'مرسى مطروح', nameEn: 'Marsa Matrouh' },
      { value: 'El Alamein', nameAr: 'العلمين', nameEn: 'El Alamein' },
      { value: 'New Alamein', nameAr: 'العلمين الجديدة', nameEn: 'New Alamein' },
      { value: 'North Coast', nameAr: 'الساحل الشمالي', nameEn: 'North Coast' },
      { value: 'El Dabaa', nameAr: 'الضبعة', nameEn: 'El Dabaa' },
      { value: 'El Hamam', nameAr: 'الحمام', nameEn: 'El Hamam' },
      { value: 'Siwa', nameAr: 'سيوة', nameEn: 'Siwa' },
    ],
  },
]

const governorateMap = new Map(
  egyptGovernorates.map((governorate) => [governorate.value, governorate]),
)

export function getGovernorateByValue(value: string): GovernorateEntry | undefined {
  return governorateMap.get(value)
}

export function isValidGovernorate(value: string): boolean {
  return governorateMap.has(value)
}

export function isValidDistrictForGovernorate(governorateValue: string, districtValue: string): boolean {
  const governorate = governorateMap.get(governorateValue)
  if (!governorate) return false
  return governorate.districts.some((district) => district.value === districtValue)
}

export function normalizeLocationSearch(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
}
