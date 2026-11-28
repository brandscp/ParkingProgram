// Renders the C01 development landing page.
function home(_request, response) {
  response.render('home', { title: 'ParkingProgram' });
}

module.exports = home;
