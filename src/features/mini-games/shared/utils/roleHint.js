const spinners = new Set([
  'Piyush Chawla', 'Yuzvendra Chahal', 'Harbhajan Singh', 'Amit Mishra', 'Rashid Khan',
  'Kuldeep Yadav', 'Ravi Bishnoi', 'Rahul Chahar', 'Shahbaz Nadeem', 'Muttiah Muralitharan',
  'Imran Tahir', 'Shadab Jakati', 'Murali Kartik', 'Shreyas Gopal', 'Noor Ahmad',
  'Pawan Negi', 'Murugan Ashwin', 'Mayank Markande', 'Suyash Sharma', 'Maheesh Theekshana',
  'Daniel Vettori', 'Bipul Sharma', 'Anil Kumble', 'Shane Warne', 'Pragyan Ojha',
  'Pravin Tambe', 'Adam Zampa', 'Mujeeb Ur Rahman', 'Adil Rashid', 'Ish Sodhi',
  'Keshav Maharaj', 'Sandeep Lamichhane', 'Tabraiz Shamsi', 'Digvesh Rathi', 'Varun Chakaravarthy',
  'Wanindu Hasaranga', 'Mitchell Santner', 'Kumar Kartikeya',
]);

const pacers = new Set([
  'Bhuvneshwar Kumar', 'Sandeep Sharma', 'Mohammed Shami', 'Mohammed Siraj', 'Trent Boult',
  'Harshal Patel', 'Praveen Kumar', 'Ishant Sharma', 'Jaydev Unadkat', 'Deepak Chahar',
  'Kagiso Rabada', 'Dale Steyn', 'Dhawal Kulkarni', 'Ashish Nehra', 'Avesh Khan',
  'RP Singh', 'Pat Cummins', 'Ashok Dinda', 'Khaleel Ahmed', 'T. Natarajan',
  'Lakshmipathy Balaji', 'Jofra Archer', 'Munaf Patel', 'Mustafizur Rahman', 'Mitchell Starc',
  'Mitchell Johnson', 'Tim Southee', 'Tushar Deshpande', 'Lockie Ferguson', 'Varun Aaron',
  'Josh Hazlewood', 'Anrich Nortje', 'Manpreet Gony', 'S Sreesanth', 'Vaibhav Arora',
  'Yash Dayal', 'Pradeep Sangwan', 'Rishi Dhawan', 'Nathan Coulter-Nile', 'Brett Lee',
  'Chris Jordan', 'Navdeep Saini', 'Kartik Tyagi', 'Wayne Parnell', 'Matheesha Pathirana',
  'Andrew Tye', 'Vijaykumar Vyshak', 'Anshul Kamboj', 'Basil Thampi', 'Jasprit Bumrah',
  'Arshdeep Singh', 'Lasith Malinga', 'Umesh Yadav', 'Zaheer Khan', 'Prasidh Krishna',
  'Mukesh Kumar', 'Harshit Rana', 'Umran Malik', 'Mark Wood', 'Akash Deep', 'Arshad Khan',
  'Lungi Ngidi', 'Dushmantha Chameera',
]);

// Cricsheet IPL innings, most frequent band: 1–3, 4–5 or 6+. Ties favor the earlier band.
const topOrder = new Set([
  'Shikhar Dhawan', 'Ajinkya Rahane', 'David Warner', 'Manish Pandey',
  'Suryakumar Yadav', 'Faf du Plessis', 'Gautam Gambhir', 'Shreyas Iyer',
  'Chris Gayle', 'Shubman Gill', 'Mayank Agarwal', 'Mandeep Singh',
  'Murali Vijay', 'Virender Sehwag', 'Rahul Tripathi', 'Aaron Finch',
  'Dwayne Smith', 'Devdutt Padikkal', 'Rahul Dravid', 'Karun Nair',
  'Kane Williamson', 'Michael Hussey', 'Manan Vohra', 'Travis Head',
  'Tillakaratne Dilshan', 'Chris Lynn', 'Kevin Pietersen', 'Cheteshwar Pujara',
  'Evin Lewis',
]);
const middleOrder = new Set([
  'David Miller', 'Manoj Tiwary', 'Shimron Hetmyer', 'Saurabh Tiwary',
  'Eoin Morgan', 'Aiden Markram', 'David Hussey', 'Sarfaraz Khan',
  'Cameron White', 'Nehal Wadhera', 'Sherfane Rutherford', 'Mohammad Kaif',
  'Dewald Brevis',
]);
const lowerMiddleOrder = new Set([
  'Tim David', 'Mithun Manhas', 'Tristan Stubbs', 'George Bailey',
  'Rovman Powell', 'Abhinav Manohar', 'Shubham Dubey',
]);

// Estimate the primary discipline by deliveries faced vs bowled, with ties going to batting.
const battingAllRounders = new Set([
  'Yusuf Pathan', 'Hardik Pandya', 'Shane Watson', 'Glenn Maxwell',
  'Yuvraj Singh', 'Deepak Hooda', 'Rahul Tewatia', 'Marcus Stoinis',
  'Jacques Kallis', 'Stuart Binny', 'Abhishek Sharma', 'Shivam Dube',
  'JP Duminy', 'Vijay Shankar', 'Abdul Samad', 'Venkatesh Iyer',
  'Abhishek Nayar', 'Shashank Singh', 'Liam Livingstone', 'Laxmi Ratan Shukla',
  'Mahipal Lomror', 'Ramandeep Singh', 'Ashutosh Sharma', 'Corey Anderson',
  'Will Jacks', 'Sameer Rizvi',
]);
const spinAllRounders = new Set([
  'Ravindra Jadeja', 'Ravichandran Ashwin', 'Axar Patel', 'Krunal Pandya',
  'Washington Sundar', 'Shakib Al Hasan', 'Shahbaz Ahmed', 'Iqbal Abdulla',
  'Krishnappa Gowtham', 'Johan Botha', 'Anukul Roy',
]);
const paceAllRounders = new Set([
  'Dwayne Bravo', 'Andre Russell', 'Shardul Thakur', 'Irfan Pathan',
  'Rajat Bhatia', 'Chris Morris', 'Sam Curran', 'Moises Henriques',
  'James Faulkner', 'Jason Holder', 'Angelo Mathews', 'Dan Christian',
  'Marco Jansen', 'Ben Stokes', 'Ajit Agarkar', 'Romario Shepherd', 'Cameron Green',
]);

export function roleHint({ role, name }) {
  if (role === 'Batsman') {
    if (topOrder.has(name)) return 'Top-order Batter';
    if (middleOrder.has(name)) return 'Middle-order Batter';
    if (lowerMiddleOrder.has(name)) return 'Lower-middle-order Batter';
  }
  if (role === 'All-Rounder') {
    if (battingAllRounders.has(name)) return 'Batting All-Rounder';
    if (spinAllRounders.has(name)) return 'Spin Bowling All-Rounder';
    if (paceAllRounders.has(name)) return 'Pace Bowling All-Rounder';
  }
  if (role !== 'Bowler') return role;
  if (spinners.has(name)) return 'Spinner';
  if (pacers.has(name)) return 'Pacer';
  return role;
}
