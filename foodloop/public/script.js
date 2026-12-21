// ===============================
// SIGNUP
// ===============================

const signupForm = document.getElementById('signupForm');

signupForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const data = Object.fromEntries(new FormData(signupForm));

  try {
    const res = await fetch('/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    const result = await res.json();

    if (res.ok) {
      alert(result.message);
      signupForm.reset();
      window.location.hash = '#login';
    } else {
      alert(result.error);
    }
  } catch (error) {
    console.error('Signup error:', error);
    alert('Could not create account. Please try again.');
  }
});

// ===============================
// LOGIN
// ===============================

const loginForm = document.getElementById('loginForm');

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const data = Object.fromEntries(new FormData(loginForm));

  try {
    const res = await fetch('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    const result = await res.json();

    if (res.ok) {
      alert(result.message);
      loginForm.reset();
      window.location.hash = '#home';
      await checkLogin();
      await loadDonations();
    } else {
      alert(result.error);
    }
  } catch (error) {
    console.error('Login error:', error);
    alert('Could not log in. Please try again.');
  }
});

// ===============================
// ROLE-BASED VISIBILITY
// ===============================

function updateRoleVisibility() {
  const donateSection = document.getElementById('donate');
  const isDonor = window.currentUser && window.currentUser.role === 'donor';

  donateSection.style.display = isDonor ? '' : 'none';

  document.querySelectorAll('a[href="#donate"]').forEach(link => {
    link.style.display = isDonor ? '' : 'none';
  });
}

// ===============================
// CHECK LOGIN STATUS
// ===============================

async function checkLogin() {
  try {
    const res = await fetch('/me');

    if (res.ok) {
      const user = await res.json();
      window.currentUser = user;

      document.getElementById('loginBtn').style.display = 'none';
      document.getElementById('signupBtn').style.display = 'none';

      const greeting = document.getElementById('userGreeting');
      greeting.textContent = `Hi, ${user.name} (${user.role})`;
      greeting.style.display = 'inline';

      document.getElementById('logoutBtn').style.display = 'inline-block';
    } else {
      window.currentUser = null;

      document.getElementById('loginBtn').style.display = 'inline-block';
      document.getElementById('signupBtn').style.display = 'inline-block';
      document.getElementById('userGreeting').style.display = 'none';
      document.getElementById('logoutBtn').style.display = 'none';
    }

    updateRoleVisibility();
    renderDonations();

  } catch (error) {
    console.error('Login check failed:', error);
  }
}

// ===============================
// LOGOUT
// ===============================

document.getElementById('logoutBtn').addEventListener('click', async () => {
  try {
    await fetch('/logout', { method: 'POST' });
    location.reload();
  } catch (error) {
    console.error('Logout failed:', error);
  }
});

// ===============================
// POST A DONATION
// ===============================

const donateForm = document.getElementById('donateForm');

donateForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!window.currentUser || window.currentUser.role !== 'donor') {
    alert('Please log in as a donor to post food.');
    return;
  }

  const formData = new FormData(donateForm);
  const price = Number(formData.get('price'));
  const qrFile = formData.get('qr');

  if (price > 0 && (!qrFile || qrFile.size === 0)) {
    alert('Please upload your payment QR for priced food.');
    return;
  }

  try {
    // No Content-Type header here: the browser sets it for file uploads
    const res = await fetch('/donations', {
      method: 'POST',
      body: formData
    });

    const result = await res.json();

    if (res.ok) {
      alert(result.message);
      donateForm.reset();
      await loadDonations();
    } else {
      alert(result.error);
    }
  } catch (error) {
    console.error('Donation error:', error);
    alert('Could not post donation. Please try again.');
  }
});

// ===============================
// LOAD AVAILABLE FOOD
// ===============================

let allDonations = [];

async function loadDonations() {
  try {
    const res = await fetch('/donations');

    if (!res.ok) throw new Error('Could not load donations');

    allDonations = await res.json();
    renderDonations();

  } catch (error) {
    console.error('Loading donations failed:', error);
  }
}

// ===============================
// SEARCH, FILTER AND DISPLAY
// ===============================

function renderDonations() {
  const foodList = document.getElementById('foodList');

  const search = document.getElementById('searchBox').value.toLowerCase();
  const type = document.getElementById('typeFilter').value;
  const location = document.getElementById('locationFilter').value;

  const filtered = allDonations.filter(donation => {
    const matchesSearch =
      donation.food_name.toLowerCase().includes(search) ||
      (donation.location || '').toLowerCase().includes(search);

    const matchesType = type === '' || donation.type === type;

    const matchesLocation =
      location === '' ||
      (donation.location || '').toLowerCase().includes(location.toLowerCase());

    return matchesSearch && matchesType && matchesLocation;
  });

  foodList.innerHTML = '';

  if (filtered.length === 0) {
    foodList.textContent = 'No food found. Try a different search.';
    return;
  }

  filtered.forEach(donation => {
    const card = document.createElement('article');
    card.className = 'card food';

    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = donation.type || 'Food';

    const heading = document.createElement('h3');
    heading.textContent = donation.food_name;

    const quantity = document.createElement('p');
    quantity.textContent = `🍽 ${donation.remaining_quantity} servings available`;

    const locationText = document.createElement('p');
    locationText.textContent = `📍 ${donation.location || 'Location not provided'}`;

    const expiry = document.createElement('p');
    expiry.textContent = `⏰ Collection by: ${donation.collection_date}`;

    const price = document.createElement('p');
    price.textContent = Number(donation.price) === 0
      ? 'Free'
      : `Rs. ${donation.price} per serving`;

    card.append(tag, heading, quantity, locationText, expiry, price);

    // Delete button: only for the donor who posted it
    if (
      window.currentUser &&
      window.currentUser.role === 'donor' &&
      window.currentUser.id === donation.donor_id
    ) {
      const deleteButton = document.createElement('button');
      deleteButton.textContent = 'Delete';
      deleteButton.className = 'btn btn-danger';
      deleteButton.addEventListener('click', () => deleteDonation(donation.id));
      card.appendChild(deleteButton);
    }

    // Claim button: only for receivers
    if (window.currentUser && window.currentUser.role === 'receiver') {
      const claimButton = document.createElement('button');
      claimButton.textContent = 'Claim Food';
      claimButton.className = 'btn claim-btn';
      claimButton.addEventListener('click', () => claimDonation(donation.id));
      card.appendChild(claimButton);
    }

    foodList.appendChild(card);
  });
}

// ===============================
// DELETE A DONATION
// ===============================

async function deleteDonation(donationId) {
  if (!confirm('Are you sure you want to delete this food posting?')) return;

  try {
    const res = await fetch(`/donations/${donationId}`, { method: 'DELETE' });
    const text = await res.text();

    let result;
    try {
      result = JSON.parse(text);
    } catch {
      alert(`Server replied ${res.status} but not JSON:\n\n` + text.slice(0, 200));
      return;
    }

    if (!res.ok) {
      alert(result.error || 'Could not delete food posting');
      return;
    }

    alert(result.message);
    await loadDonations();

  } catch (error) {
    console.error('Delete error:', error);
    alert('Could not reach the server: ' + error.message);
  }
}
// ===============================
// CLAIM A DONATION
// ===============================

async function claimDonation(donationId) {
  const donation = allDonations.find(d => d.id === donationId);
  if (!donation) return;

  const entered = prompt('How many servings would you like to claim?');
  if (entered === null) return;

  const claimQuantity = Number(entered);

  if (!Number.isInteger(claimQuantity) || claimQuantity < 1) {
    alert('Please enter a valid whole number.');
    return;
  }

  if (claimQuantity > donation.remaining_quantity) {
    alert(`Only ${donation.remaining_quantity} servings are available.`);
    return;
  }

  try {
    const res = await fetch(`/donations/${donationId}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: claimQuantity })
    });

    const result = await res.json();

    if (!res.ok) {
      alert(result.error);
      return;
    }

    if (Number(result.price) > 0) {
      if (!result.qr_image) {
        alert('Food was claimed, but the donor payment QR was not returned.');
      } else {
        showPaymentQR(result);
      }
    } else {
      alert(result.message);
    }

    await loadDonations();

  } catch (error) {
    console.error('Claim error:', error);
    alert('Claim failed: ' + error.message);
  }
}

// ===============================
// SHOW PAYMENT QR POPUP
// ===============================

function showPaymentQR(result) {
  const qrCode = document.getElementById('qrCode');
  const qrAmount = document.getElementById('qrAmount');

  qrCode.innerHTML = '';

  const image = document.createElement('img');
  image.src = result.qr_image;
  image.alt = 'Donor payment QR code';
  image.style.width = '100%';
  image.style.maxWidth = '250px';
  image.style.height = 'auto';
  qrCode.appendChild(image);

  qrAmount.textContent = `Please pay Rs. ${result.total}`;

  window.location.hash = '#qr';
}

// ===============================
// CONNECT FILTER INPUTS
// ===============================

document.getElementById('searchBox').addEventListener('input', renderDonations);
document.getElementById('typeFilter').addEventListener('change', renderDonations);
document.getElementById('locationFilter').addEventListener('change', renderDonations);

// ===============================
// INITIAL PAGE LOAD
// ===============================

checkLogin();
loadDonations();